import { create } from 'zustand'
import type { Patch } from '../domain/entities/patch'
import { clampSlotNumber, normalizePatchName } from '../domain/rules/chainRules'
import {
  parseZptcToPatch,
  sanitizePatchFilename,
  serializePatchToZptc,
} from '../domain/zptcCodec'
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
import {
  clearOfflinePatches,
  getAllOfflinePatches,
  getOfflinePatch,
  getPendingSyncSlots,
  removeOfflinePatch,
  saveOfflinePatch,
} from '../services/storage/offlinePatchStorage'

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
  pendingSyncSlots: number[]
  isPushingPending: boolean

  initialize: () => Promise<void>
  selectSlot: (slotNumber: number) => Promise<void>
  updatePatchName: (rawName: string) => void
  changeKnobValue: (slotIndex: number, paramId: number, value: number) => void
  togglePedalBypass: (slotIndex: number) => void
  saveCurrentPatchToFlash: () => Promise<void>
  pushPendingPatchesToPedal: () => Promise<void>
  exportCurrentPatchZptc: () => void
  importPatchFromZptc: (file: File) => Promise<void>
  submitAiPrompt: (prompt: string) => Promise<void>
  toggleGatewayMode: () => Promise<void>
}

let activeGateway: IPedalboardGateway | null = null
let logSequence = 0
let hasLoggedConnectionError = false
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
    pendingSyncSlots: getPendingSyncSlots(),
    isPushingPending: false,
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
        const nextWs = event.payload.wsConnected ?? get().wsConnected
        const nextMidi = event.payload.midiConnected
        const recovered = nextWs && hasLoggedConnectionError
        if (recovered) {
          hasLoggedConnectionError = false
        }
        set((state) => ({
          midiConnected: nextMidi,
          wsConnected: nextWs,
          lastTelemetryMsg: event.payload.message ?? state.lastTelemetryMsg,
          aiLogs: recovered
            ? [
                ...state.aiLogs,
                createLogEntry(
                  'SYSTEM',
                  nextMidi
                    ? 'Conexão restaurada: Backend FastAPI + Zoom G1X Four online.'
                    : 'Conexão restaurada com o backend FastAPI (porta 8000).',
                ),
              ]
            : state.aiLogs,
        }))
        break
      }

      case 'PATCH_UPDATED': {
        const { patch, updatedParamKeys } = event.payload
        const pendingSyncSlots = get().isMockMode
          ? saveOfflinePatch(patch)
          : get().pendingSyncSlots
        set((state) => ({
          currentPatch: patch,
          pendingSyncSlots,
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

      case 'SLOTS_MUTATED': {
        const { patches, telemetryMsg } = event.payload
        const bySlot = new Map(patches.map((p) => [p.slotNumber, p]))
        let pendingSyncSlots = get().pendingSyncSlots
        if (get().isMockMode) {
          for (const mutated of patches) {
            pendingSyncSlots = saveOfflinePatch(mutated)
          }
        }

        set((state) => {
          const presetMap = new Map(
            state.presets.map((preset) => [preset.slotNumber, preset]),
          )
          for (const mutated of patches) {
            presetMap.set(mutated.slotNumber, {
              slotNumber: mutated.slotNumber,
              name: mutated.name,
            })
          }
          const nextPresets = Array.from(presetMap.values()).sort(
            (a, b) => a.slotNumber - b.slotNumber,
          )
          const nextCurrent =
            state.currentPatch && bySlot.has(state.currentPatch.slotNumber)
              ? bySlot.get(state.currentPatch.slotNumber)!
              : state.currentPatch

          return {
            currentPatch: nextCurrent,
            presets: nextPresets,
            pendingSyncSlots,
            lastTelemetryMsg: telemetryMsg,
          }
        })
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
      const [rawPresets, fetchedPatch] = await Promise.all([
        gateway.listPresets(),
        gateway.getPatch(DEFAULT_INITIAL_SLOT),
      ])

      const stagedList = getAllOfflinePatches()
      const stagedBySlot = new Map(
        stagedList.map((entry) => [entry.patch.slotNumber, entry.patch]),
      )

      const initialPatch =
        isMockMode && stagedBySlot.has(DEFAULT_INITIAL_SLOT)
          ? stagedBySlot.get(DEFAULT_INITIAL_SLOT)!
          : fetchedPatch

      const mergedPresets = rawPresets.map((preset) => {
        if (preset.slotNumber === initialPatch.slotNumber) {
          return { ...preset, name: initialPatch.name }
        }
        const staged = stagedBySlot.get(preset.slotNumber)
        return staged ? { ...preset, name: staged.name } : preset
      })

      set({
        presets: mergedPresets,
        currentPatch: initialPatch,
        pendingSyncSlots: getPendingSyncSlots(),
        lastTelemetryMsg: `LOADED Slot ${initialPatch.slotNumber} "${initialPatch.name.trim()}"`,
      })
    },

    selectSlot: async (slotNumber: number) => {
      const targetSlot = clampSlotNumber(slotNumber)
      const { isMockMode } = get()
      const gateway = activeGateway ?? ensureGatewayConnected(isMockMode)
      const staged = isMockMode ? getOfflinePatch(targetSlot) : null
      const patch = staged ? staged.patch : await gateway.getPatch(targetSlot)
      set((state) => ({
        currentPatch: patch,
        presets: state.presets.map((preset) =>
          preset.slotNumber === patch.slotNumber
            ? { ...preset, name: patch.name }
            : preset,
        ),
        lastTelemetryMsg: `PC Slot ${patch.slotNumber} "${patch.name.trim()}"`,
      }))
    },

    updatePatchName: (rawName: string) => {
      const normalized = normalizePatchName(rawName)
      const state = get()
      if (!state.currentPatch) {
        return
      }
      const nextPatch: Patch = {
        ...state.currentPatch,
        name: normalized,
        isDirty: true,
      }
      const pendingSyncSlots = state.isMockMode
        ? saveOfflinePatch(nextPatch)
        : state.pendingSyncSlots

      set({
        currentPatch: nextPatch,
        pendingSyncSlots,
        presets: state.presets.map((preset) =>
          preset.slotNumber === nextPatch.slotNumber
            ? { ...preset, name: normalized }
            : preset,
        ),
        lastTelemetryMsg: `RENAME Slot ${nextPatch.slotNumber} "${normalized.trim()}"`,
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

      const nextPatch: Patch = {
        ...state.currentPatch,
        effects: updatedEffects,
        isDirty: true,
      }
      const pendingSyncSlots = state.isMockMode
        ? saveOfflinePatch(nextPatch)
        : state.pendingSyncSlots

      set({
        currentPatch: nextPatch,
        pendingSyncSlots,
        lastTelemetryMsg: `0x31 Slot ${nextPatch.slotNumber} Param ${paramId} = ${clampedValue}`,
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

      const nextPatch: Patch = {
        ...state.currentPatch,
        effects: updatedEffects,
        isDirty: true,
      }
      const pendingSyncSlots = state.isMockMode
        ? saveOfflinePatch(nextPatch)
        : state.pendingSyncSlots

      set({
        currentPatch: nextPatch,
        pendingSyncSlots,
        lastTelemetryMsg: `0x31 Slot ${nextPatch.slotNumber} FX ${slotIndex} ${nextBypassed ? 'BYPASS' : 'ON'}`,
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

      const pendingSyncSlots = isMockMode
        ? saveOfflinePatch(normalizedPatch)
        : removeOfflinePatch(normalizedPatch.slotNumber)

      set((state) => ({
        currentPatch: state.currentPatch
          ? { ...state.currentPatch, name: normalizedPatch.name, isDirty: false }
          : null,
        pendingSyncSlots,
        presets: state.presets.map((preset) =>
          preset.slotNumber === normalizedPatch.slotNumber
            ? { ...preset, name: normalizedPatch.name }
            : preset,
        ),
        lastTelemetryMsg: isMockMode
          ? `STAGED OFFLINE Slot ${normalizedPatch.slotNumber} (PENDING SYNC)`
          : `0x45 FLASH SAVED Slot ${normalizedPatch.slotNumber}`,
      }))
    },

    pushPendingPatchesToPedal: async () => {
      const { isMockMode, midiConnected } = get()
      const pending = getAllOfflinePatches()
      if (pending.length === 0) {
        return
      }
      const gateway = activeGateway ?? ensureGatewayConnected(isMockMode)
      if (!midiConnected && !isMockMode) {
        return
      }

      set({ isPushingPending: true })
      let syncedCount = 0
      try {
        for (const entry of pending) {
          const normalizedPatch: Patch = {
            ...entry.patch,
            name: normalizePatchName(entry.patch.name),
            isDirty: false,
          }
          await gateway.saveToFlash(normalizedPatch)
          const remainingSlots = removeOfflinePatch(normalizedPatch.slotNumber)
          syncedCount += 1

          set((state) => ({
            pendingSyncSlots: remainingSlots,
            currentPatch:
              state.currentPatch &&
              state.currentPatch.slotNumber === normalizedPatch.slotNumber
                ? { ...normalizedPatch, isDirty: false }
                : state.currentPatch,
            presets: state.presets.map((preset) =>
              preset.slotNumber === normalizedPatch.slotNumber
                ? { ...preset, name: normalizedPatch.name }
                : preset,
            ),
          }))
        }

        set((state) => ({
          aiLogs: [
            ...state.aiLogs,
            createLogEntry(
              'SYSTEM',
              `PUSH TO PEDAL concluído: ${syncedCount} patch(es) gravado(s) na Flash via SysEx 0x45.`,
            ),
          ],
          lastTelemetryMsg: `0x45 PUSHED ${syncedCount} PATCH(ES) TO PEDAL`,
        }))
      } finally {
        set({ isPushingPending: false })
      }
    },

    exportCurrentPatchZptc: () => {
      const { currentPatch } = get()
      if (!currentPatch) {
        return
      }
      const binary = serializePatchToZptc(currentPatch)
      const filename = sanitizePatchFilename(currentPatch.name)

      if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([binary.slice().buffer], {
          type: 'application/octet-stream',
        })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
      }

      set((state) => ({
        aiLogs: [
          ...state.aiLogs,
          createLogEntry(
            'SYSTEM',
            `Patch exportado: ${filename} (${binary.length} bytes, Slot ${currentPatch.slotNumber}).`,
          ),
        ],
        lastTelemetryMsg: `EXPORT .ZPTC "${filename}" (${binary.length}B)`,
      }))
    },

    importPatchFromZptc: async (file: File) => {
      const targetSlot = get().currentPatch?.slotNumber ?? DEFAULT_INITIAL_SLOT
      try {
        const buffer = await file.arrayBuffer()
        const importedPatch = parseZptcToPatch(buffer, targetSlot)
        const pendingSyncSlots = saveOfflinePatch(importedPatch)

        set((state) => ({
          currentPatch: importedPatch,
          pendingSyncSlots,
          presets: state.presets.map((preset) =>
            preset.slotNumber === importedPatch.slotNumber
              ? { ...preset, name: importedPatch.name }
              : preset,
          ),
          aiLogs: [
            ...state.aiLogs,
            createLogEntry(
              'SYSTEM',
              `Patch importado de "${file.name}" no Slot ${importedPatch.slotNumber} ("${importedPatch.name.trim()}", ${importedPatch.effects.length} efeito(s)) — marcado como PENDING SYNC.`,
            ),
          ],
          lastTelemetryMsg: `IMPORT .ZPTC Slot ${importedPatch.slotNumber} "${importedPatch.name.trim()}"`,
        }))
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Falha ao ler arquivo .zptc.'
        set((state) => ({
          aiLogs: [
            ...state.aiLogs,
            createLogEntry('SYSTEM', `Erro ao importar "${file.name}": ${message}`),
          ],
          lastTelemetryMsg: `ERR .ZPTC // ${message}`,
        }))
      }
    },

    submitAiPrompt: async (prompt: string) => {
      const trimmed = prompt.trim()
      if (!trimmed) {
        return
      }
      const gateway = activeGateway ?? ensureGatewayConnected(get().isMockMode)
      const activeSlot = get().currentPatch?.slotNumber

      set((state) => ({
        aiLogs: [...state.aiLogs, createLogEntry('USER', trimmed)],
        isAiProcessing: true,
      }))

      try {
        await gateway.sendAiPrompt(trimmed, activeSlot)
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
        const syncedPresets = presets.map((preset) =>
          preset.slotNumber === patch.slotNumber
            ? { ...preset, name: patch.name }
            : preset,
        )
        set({
          presets: syncedPresets,
          currentPatch: patch,
          lastTelemetryMsg: `${nextMockMode ? 'MOCK' : 'LIVE'} Slot ${patch.slotNumber} "${patch.name.trim()}"`,
        })
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Falha ao conectar no gateway.'
        const shouldLog = !hasLoggedConnectionError
        hasLoggedConnectionError = true
        set((state) => ({
          aiLogs: shouldLog
            ? [
                ...state.aiLogs,
                createLogEntry(
                  'SYSTEM',
                  `Backend FastAPI indisponível na porta 8000 (${message}).`,
                ),
              ]
            : state.aiLogs,
          lastTelemetryMsg: `ERR // ${message}`,
        }))
      }
    },
  }
})

export function resetPedalboardStore(useMock = true, clearStorage = true): void {
  if (activeGateway) {
    activeGateway.disconnect()
    activeGateway = null
  }
  clearAllHighlightTimers()
  if (clearStorage) {
    clearOfflinePatches()
  }
  logSequence = 0
  hasLoggedConnectionError = false
  usePedalboardStore.setState(createInitialState(useMock))
}
