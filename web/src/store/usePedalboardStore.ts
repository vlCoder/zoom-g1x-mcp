import { create } from 'zustand'
import type { Patch } from '../domain/entities/patch'
import { clampSlotNumber, normalizePatchName } from '../domain/rules/chainRules'
import {
  createPedalboardGateway,
  isDefaultMockMode,
} from '../services/gatewayFactory'
import type {
  AiLogSource,
  IPedalboardGateway,
  PresetSummary,
  WsIncomingEvent,
} from '../services/ports/pedalboardGateway'

const DEFAULT_INITIAL_SLOT = 17
const AI_HIGHLIGHT_DURATION_MS = 800

export interface AiLogEntry {
  id: string
  timestamp: string
  source: AiLogSource
  text: string
}

export interface PedalboardState {
  currentPatch: Patch | null
  presets: PresetSummary[]
  midiConnected: boolean
  wsConnected: boolean
  isMockMode: boolean
  lastTelemetryMsg: string
  aiLogs: AiLogEntry[]
  activeSkill: string | null
  isAiProcessing: boolean
  recentlyAiUpdatedParams: Record<string, boolean>

  initialize: () => Promise<void>
  selectSlot: (slotNumber: number) => Promise<void>
  updatePatchName: (rawName: string) => void
  changeKnobValue: (slotIndex: number, paramId: number, value: number) => void
  togglePedalBypass: (slotIndex: number) => void
  saveCurrentPatchToFlash: () => Promise<void>
  submitAiPrompt: (prompt: string) => Promise<void>
  toggleGatewayMode: () => Promise<void>
}

let activeGateway: IPedalboardGateway | null = null
let logSequence = 0
const highlightTimers = new Map<string, ReturnType<typeof setTimeout>>()

function createLogEntry(source: AiLogSource, text: string): AiLogEntry {
  logSequence += 1
  const now = new Date()
  const timestamp = now.toTimeString().slice(0, 8)
  return {
    id: `log-${logSequence}-${now.getTime()}`,
    timestamp,
    source,
    text,
  }
}

function clearAllHighlightTimers(): void {
  for (const timer of highlightTimers.values()) {
    clearTimeout(timer)
  }
  highlightTimers.clear()
}

function createInitialState(useMock: boolean = isDefaultMockMode()) {
  return {
    currentPatch: null,
    presets: [] as PresetSummary[],
    midiConnected: false,
    wsConnected: false,
    isMockMode: useMock,
    lastTelemetryMsg: 'READY // ZOOM G1X FOUR',
    aiLogs: [] as AiLogEntry[],
    activeSkill: null,
    isAiProcessing: false,
    recentlyAiUpdatedParams: {} as Record<string, boolean>,
  }
}

export const usePedalboardStore = create<PedalboardState>((set, get) => {
  const markParamsHighlighted = (keys: string[]) => {
    if (keys.length === 0) {
      return
    }

    set((state) => {
      const next = { ...state.recentlyAiUpdatedParams }
      for (const key of keys) {
        next[key] = true
      }
      return { recentlyAiUpdatedParams: next }
    })

    for (const key of keys) {
      const existing = highlightTimers.get(key)
      if (existing !== undefined) {
        clearTimeout(existing)
      }
      const timer = setTimeout(() => {
        highlightTimers.delete(key)
        set((state) => {
          const next = { ...state.recentlyAiUpdatedParams }
          delete next[key]
          return { recentlyAiUpdatedParams: next }
        })
      }, AI_HIGHLIGHT_DURATION_MS)
      highlightTimers.set(key, timer)
    }
  }

  const handleIncomingEvent = (event: WsIncomingEvent) => {
    switch (event.type) {
      case 'MIDI_STATUS': {
        set((state) => ({
          midiConnected: event.payload.midiConnected,
          wsConnected: event.payload.wsConnected ?? state.wsConnected,
          lastTelemetryMsg: event.payload.message ?? state.lastTelemetryMsg,
        }))
        break
      }

      case 'PATCH_UPDATED': {
        const { patch, updatedParamKeys } = event.payload
        set((state) => ({
          currentPatch: patch,
          presets: state.presets.map((preset) =>
            preset.slotNumber === patch.slotNumber
              ? { ...preset, name: patch.name }
              : preset,
          ),
          lastTelemetryMsg: `0x28 Slot ${patch.slotNumber} "${patch.name.trim()}"`,
        }))
        if (updatedParamKeys && updatedParamKeys.length > 0) {
          markParamsHighlighted(updatedParamKeys)
        }
        break
      }

      case 'PARAMETER_CHANGED': {
        const { slotIndex, paramId, value, fromAi } = event.payload
        set((state) => {
          if (!state.currentPatch) {
            return state
          }
          const updatedEffects = state.currentPatch.effects.map((effect) => {
            if (effect.slotIndex !== slotIndex) {
              return effect
            }
            return {
              ...effect,
              parameters: effect.parameters.map((param) =>
                Number(param.id) === paramId ? { ...param, value } : param,
              ),
            }
          })
          return {
            currentPatch: {
              ...state.currentPatch,
              effects: updatedEffects,
              isDirty: true,
            },
            lastTelemetryMsg: `0x31 Slot ${state.currentPatch.slotNumber} Param ${paramId} = ${value}`,
          }
        })
        if (fromAi) {
          markParamsHighlighted([`${slotIndex}-${paramId}`])
        }
        break
      }

      case 'AI_LOG': {
        const { source, text, activeSkill, isProcessing } = event.payload
        set((state) => ({
          aiLogs: [...state.aiLogs, createLogEntry(source, text)],
          activeSkill: activeSkill !== undefined ? activeSkill : state.activeSkill,
          isAiProcessing:
            isProcessing !== undefined ? isProcessing : state.isAiProcessing,
        }))
        break
      }

      case 'FLASH_SAVED': {
        const { slotNumber, name } = event.payload
        set((state) => ({
          currentPatch:
            state.currentPatch && state.currentPatch.slotNumber === slotNumber
              ? { ...state.currentPatch, name, isDirty: false }
              : state.currentPatch,
          presets: state.presets.map((preset) =>
            preset.slotNumber === slotNumber ? { ...preset, name } : preset,
          ),
          lastTelemetryMsg: `0x45 FLASH SAVED Slot ${slotNumber} "${name.trim()}"`,
        }))
        break
      }
    }
  }

  const ensureGatewayConnected = (useMock: boolean): IPedalboardGateway => {
    if (activeGateway) {
      activeGateway.disconnect()
    }
    const gateway = createPedalboardGateway(useMock)
    activeGateway = gateway
    gateway.connect(handleIncomingEvent)
    return gateway
  }

  return {
    ...createInitialState(),

    initialize: async () => {
      const { isMockMode } = get()
      const gateway = ensureGatewayConnected(isMockMode)
      const [presets, initialPatch] = await Promise.all([
        gateway.listPresets(),
        gateway.getPatch(DEFAULT_INITIAL_SLOT),
      ])

      set({
        presets,
        currentPatch: initialPatch,
        lastTelemetryMsg: `LOADED Slot ${initialPatch.slotNumber} "${initialPatch.name.trim()}"`,
      })
    },

    selectSlot: async (slotNumber: number) => {
      const targetSlot = clampSlotNumber(slotNumber)
      const gateway = activeGateway ?? ensureGatewayConnected(get().isMockMode)
      const patch = await gateway.getPatch(targetSlot)
      set({
        currentPatch: patch,
        lastTelemetryMsg: `PC Slot ${patch.slotNumber} "${patch.name.trim()}"`,
      })
    },

    updatePatchName: (rawName: string) => {
      const normalized = normalizePatchName(rawName)
      set((state) => {
        if (!state.currentPatch) {
          return state
        }
        return {
          currentPatch: {
            ...state.currentPatch,
            name: normalized,
            isDirty: true,
          },
          lastTelemetryMsg: `RENAME Slot ${state.currentPatch.slotNumber} "${normalized.trim()}"`,
        }
      })
    },

    changeKnobValue: (slotIndex: number, paramId: number, value: number) => {
      const state = get()
      if (!state.currentPatch) {
        return
      }

      let clampedValue = value
      const updatedEffects = state.currentPatch.effects.map((effect) => {
        if (effect.slotIndex !== slotIndex) {
          return effect
        }
        return {
          ...effect,
          parameters: effect.parameters.map((param) => {
            if (Number(param.id) !== paramId) {
              return param
            }
            clampedValue = Math.min(param.max, Math.max(param.min, value))
            return { ...param, value: clampedValue }
          }),
        }
      })

      set({
        currentPatch: {
          ...state.currentPatch,
          effects: updatedEffects,
          isDirty: true,
        },
        lastTelemetryMsg: `0x31 Slot ${state.currentPatch.slotNumber} Param ${paramId} = ${clampedValue}`,
      })

      activeGateway?.setParameter(slotIndex, paramId, clampedValue)
    },

    togglePedalBypass: (slotIndex: number) => {
      const state = get()
      if (!state.currentPatch) {
        return
      }

      let nextBypassed = false
      const updatedEffects = state.currentPatch.effects.map((effect) => {
        if (effect.slotIndex !== slotIndex) {
          return effect
        }
        nextBypassed = !effect.bypassed
        return { ...effect, bypassed: nextBypassed }
      })

      set({
        currentPatch: {
          ...state.currentPatch,
          effects: updatedEffects,
          isDirty: true,
        },
        lastTelemetryMsg: `0x31 Slot ${state.currentPatch.slotNumber} FX ${slotIndex} ${nextBypassed ? 'BYPASS' : 'ON'}`,
      })

      activeGateway?.toggleBypass(slotIndex, nextBypassed)
    },

    saveCurrentPatchToFlash: async () => {
      const { currentPatch, isMockMode } = get()
      if (!currentPatch) {
        return
      }
      const gateway = activeGateway ?? ensureGatewayConnected(isMockMode)
      const normalizedPatch: Patch = {
        ...currentPatch,
        name: normalizePatchName(currentPatch.name),
      }
      await gateway.saveToFlash(normalizedPatch)

      set((state) => ({
        currentPatch: state.currentPatch
          ? { ...state.currentPatch, name: normalizedPatch.name, isDirty: false }
          : null,
        presets: state.presets.map((preset) =>
          preset.slotNumber === normalizedPatch.slotNumber
            ? { ...preset, name: normalizedPatch.name }
            : preset,
        ),
        lastTelemetryMsg: `0x45 FLASH SAVED Slot ${normalizedPatch.slotNumber}`,
      }))
    },

    submitAiPrompt: async (prompt: string) => {
      const trimmed = prompt.trim()
      if (!trimmed) {
        return
      }
      const gateway = activeGateway ?? ensureGatewayConnected(get().isMockMode)

      set((state) => ({
        aiLogs: [...state.aiLogs, createLogEntry('USER', trimmed)],
        isAiProcessing: true,
      }))

      try {
        await gateway.sendAiPrompt(trimmed)
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Erro ao processar prompt de IA.'
        set((state) => ({
          aiLogs: [...state.aiLogs, createLogEntry('SYSTEM', message)],
          isAiProcessing: false,
          activeSkill: null,
        }))
      }
    },

    toggleGatewayMode: async () => {
      const nextMockMode = !get().isMockMode
      const targetSlot = get().currentPatch?.slotNumber ?? DEFAULT_INITIAL_SLOT

      clearAllHighlightTimers()
      set({
        isMockMode: nextMockMode,
        midiConnected: false,
        wsConnected: false,
        recentlyAiUpdatedParams: {},
        lastTelemetryMsg: nextMockMode
          ? 'SWITCHING TO MOCK SIMULATOR...'
          : 'SWITCHING TO LIVE HARDWARE...',
      })

      const gateway = ensureGatewayConnected(nextMockMode)
      try {
        const [presets, patch] = await Promise.all([
          gateway.listPresets(),
          gateway.getPatch(targetSlot),
        ])
        set({
          presets,
          currentPatch: patch,
          lastTelemetryMsg: `${nextMockMode ? 'MOCK' : 'LIVE'} Slot ${patch.slotNumber} "${patch.name.trim()}"`,
        })
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Falha ao conectar no gateway.'
        set((state) => ({
          aiLogs: [...state.aiLogs, createLogEntry('SYSTEM', message)],
          lastTelemetryMsg: `ERR // ${message}`,
        }))
      }
    },
  }
})

export function resetPedalboardStore(useMock = true): void {
  if (activeGateway) {
    activeGateway.disconnect()
    activeGateway = null
  }
  clearAllHighlightTimers()
  logSequence = 0
  usePedalboardStore.setState(createInitialState(useMock))
}
