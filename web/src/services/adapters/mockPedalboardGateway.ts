import type { EffectSlot, Patch } from '../../domain/entities/patch'
import { normalizePatchName } from '../../domain/rules/chainRules'
import type {
  IPedalboardGateway,
  PresetSummary,
  WsIncomingEvent,
} from '../ports/pedalboardGateway'

function clonePatch(patch: Patch): Patch {
  return {
    ...patch,
    effects: patch.effects.map((effect) => ({
      ...effect,
      parameters: effect.parameters.map((param) => ({ ...param })),
    })),
  }
}

function createOceanAveEffects(): EffectSlot[] {
  return [
    {
      slotIndex: 0,
      effectId: 'ZNR',
      name: 'ZNR',
      category: 'DYNAMICS',
      bypassed: false,
      dspCost: 8,
      parameters: [
        { id: '0', name: 'DETCT', value: 0, min: 0, max: 1, defaultValue: 0 },
        { id: '1', name: 'DEPTH', value: 100, min: 0, max: 100, defaultValue: 100 },
        { id: '2', name: 'THRSH', value: 30, min: 0, max: 100, defaultValue: 30 },
        { id: '3', name: 'DECAY', value: 0, min: 0, max: 100, defaultValue: 0 },
      ],
    },
    {
      slotIndex: 1,
      effectId: 'TS_DRIVE',
      name: 'TS Drive',
      category: 'DRIVE',
      bypassed: false,
      dspCost: 14,
      parameters: [
        { id: '0', name: 'GAIN', value: 8, min: 0, max: 100, defaultValue: 10 },
        { id: '1', name: 'BOOST', value: 0, min: 0, max: 1, defaultValue: 0 },
        { id: '2', name: 'TONE', value: 70, min: 0, max: 100, defaultValue: 65 },
        { id: '3', name: 'VOL', value: 75, min: 0, max: 100, defaultValue: 75 },
      ],
    },
    {
      slotIndex: 2,
      effectId: 'RECTI_ORG',
      name: 'RECTI ORG',
      category: 'AMP',
      bypassed: false,
      dspCost: 42,
      parameters: [
        { id: '0', name: 'MODE', value: 1, min: 0, max: 1, defaultValue: 1 },
        { id: '1', name: 'BASS', value: 45, min: 0, max: 100, defaultValue: 46 },
        { id: '2', name: 'MID', value: 72, min: 0, max: 100, defaultValue: 70 },
        { id: '3', name: 'TREBLE', value: 70, min: 0, max: 100, defaultValue: 68 },
        { id: '4', name: 'PRES', value: 58, min: 0, max: 100, defaultValue: 55 },
        { id: '5', name: 'GAIN', value: 65, min: 0, max: 100, defaultValue: 65 },
        { id: '6', name: 'VOL', value: 78, min: 0, max: 100, defaultValue: 75 },
      ],
    },
    {
      slotIndex: 3,
      effectId: 'MS4X12',
      name: 'MS4x12',
      category: 'CABINET',
      bypassed: false,
      dspCost: 22,
      parameters: [
        { id: '0', name: 'MIC', value: 1, min: 0, max: 1, defaultValue: 1 },
        { id: '1', name: 'D57_D421', value: 45, min: 0, max: 100, defaultValue: 50 },
        { id: '2', name: 'HI', value: 58, min: 0, max: 100, defaultValue: 55 },
        { id: '3', name: 'LO', value: 50, min: 0, max: 100, defaultValue: 52 },
      ],
    },
    {
      slotIndex: 4,
      effectId: 'CHORUS',
      name: 'Chorus',
      category: 'MODULATION',
      bypassed: true,
      dspCost: 12,
      parameters: [
        { id: '0', name: 'DEPTH', value: 35, min: 0, max: 100, defaultValue: 35 },
        { id: '1', name: 'RATE', value: 25, min: 1, max: 50, defaultValue: 25 },
        { id: '2', name: 'TONE', value: 5, min: 0, max: 10, defaultValue: 5 },
        { id: '3', name: 'MIX', value: 35, min: 0, max: 100, defaultValue: 35 },
      ],
    },
  ]
}

function createSiameseDreamEffects(): EffectSlot[] {
  return [
    {
      slotIndex: 0,
      effectId: 'ZNR',
      name: 'ZNR',
      category: 'DYNAMICS',
      bypassed: false,
      dspCost: 8,
      parameters: [
        { id: '0', name: 'DETCT', value: 0, min: 0, max: 1, defaultValue: 0 },
        { id: '1', name: 'DEPTH', value: 100, min: 0, max: 100, defaultValue: 100 },
        { id: '2', name: 'THRSH', value: 35, min: 0, max: 100, defaultValue: 30 },
        { id: '3', name: 'DECAY', value: 0, min: 0, max: 100, defaultValue: 0 },
      ],
    },
    {
      slotIndex: 1,
      effectId: 'NYC_MUFF',
      name: 'NYC Muff',
      category: 'DRIVE',
      bypassed: false,
      dspCost: 14,
      parameters: [
        { id: '0', name: 'SUSTAIN', value: 82, min: 0, max: 100, defaultValue: 75 },
        { id: '1', name: 'TONE', value: 56, min: 0, max: 100, defaultValue: 55 },
        { id: '2', name: 'BAL', value: 100, min: 0, max: 100, defaultValue: 100 },
        { id: '3', name: 'VOL', value: 78, min: 0, max: 100, defaultValue: 75 },
      ],
    },
    {
      slotIndex: 2,
      effectId: 'MS_800',
      name: 'MS 800',
      category: 'AMP',
      bypassed: false,
      dspCost: 38,
      parameters: [
        { id: '0', name: 'INPUT', value: 1, min: 0, max: 1, defaultValue: 1 },
        { id: '1', name: 'BASS', value: 50, min: 0, max: 100, defaultValue: 50 },
        { id: '2', name: 'MID', value: 74, min: 0, max: 100, defaultValue: 70 },
        { id: '3', name: 'TREBLE', value: 62, min: 0, max: 100, defaultValue: 62 },
        { id: '4', name: 'PRES', value: 55, min: 0, max: 100, defaultValue: 55 },
        { id: '5', name: 'GAIN', value: 52, min: 0, max: 100, defaultValue: 60 },
        { id: '6', name: 'VOL', value: 78, min: 0, max: 100, defaultValue: 75 },
      ],
    },
    {
      slotIndex: 3,
      effectId: 'MS4X12',
      name: 'MS4x12',
      category: 'CABINET',
      bypassed: false,
      dspCost: 22,
      parameters: [
        { id: '0', name: 'MIC', value: 1, min: 0, max: 1, defaultValue: 1 },
        { id: '1', name: 'D57_D421', value: 50, min: 0, max: 100, defaultValue: 50 },
        { id: '2', name: 'HI', value: 55, min: 0, max: 100, defaultValue: 55 },
        { id: '3', name: 'LO', value: 52, min: 0, max: 100, defaultValue: 52 },
      ],
    },
    {
      slotIndex: 4,
      effectId: 'CHORUS',
      name: 'Chorus',
      category: 'MODULATION',
      bypassed: true,
      dspCost: 12,
      parameters: [
        { id: '0', name: 'DEPTH', value: 30, min: 0, max: 100, defaultValue: 35 },
        { id: '1', name: 'RATE', value: 20, min: 1, max: 50, defaultValue: 25 },
        { id: '2', name: 'TONE', value: 5, min: 0, max: 10, defaultValue: 5 },
        { id: '3', name: 'MIX', value: 30, min: 0, max: 100, defaultValue: 35 },
      ],
    },
  ]
}

const INITIAL_PRESET_NAMES: Record<number, string> = {
  10: '30STM CLN ',
  11: '30STM DRV ',
  12: 'OASIS BASE',
  13: 'OASIS SOLO',
  14: 'MUFF 90S  ',
  15: 'SLEEP T   ',
  16: 'BLINK 182 ',
  17: 'OCEAN AVE ',
  18: 'SDRE EMO  ',
  19: 'DEFTONES  ',
  20: 'HYBRID TH ',
  21: 'SILVERCHR ',
  22: 'PEARL JAM ',
  23: 'SAMIAM 94 ',
  24: 'FACE2FACE ',
  25: 'EMPTY     ',
}

export class MockPedalboardGateway implements IPedalboardGateway {
  private listener: ((event: WsIncomingEvent) => void) | null = null
  private patches = new Map<number, Patch>()
  private activeSlot = 17
  private timers = new Set<ReturnType<typeof setTimeout>>()

  constructor() {
    for (let slot = 10; slot <= 25; slot++) {
      const name = normalizePatchName(INITIAL_PRESET_NAMES[slot] ?? 'EMPTY')
      const effects = slot === 17 ? createOceanAveEffects() : createOceanAveEffects()
      this.patches.set(slot, {
        slotNumber: slot,
        name,
        effects,
        isDirty: false,
      })
    }
  }

  connect(onEvent: (event: WsIncomingEvent) => void): void {
    this.listener = onEvent
    this.emit({
      type: 'MIDI_STATUS',
      payload: {
        midiConnected: true,
        wsConnected: true,
        message: 'SIMULATOR ONLINE (ZOOM G1X FOUR MOCK)',
      },
    })
  }

  disconnect(): void {
    for (const timer of this.timers) {
      clearTimeout(timer)
    }
    this.timers.clear()
    this.listener = null
  }

  async getPatch(slotNumber: number): Promise<Patch> {
    this.activeSlot = slotNumber
    const existing = this.patches.get(slotNumber)
    if (existing) {
      return clonePatch(existing)
    }
    const emptyPatch: Patch = {
      slotNumber,
      name: normalizePatchName('EMPTY'),
      effects: [],
      isDirty: false,
    }
    this.patches.set(slotNumber, clonePatch(emptyPatch))
    return emptyPatch
  }

  async listPresets(): Promise<PresetSummary[]> {
    return Array.from(this.patches.values())
      .sort((a, b) => a.slotNumber - b.slotNumber)
      .map((patch) => ({
        slotNumber: patch.slotNumber,
        name: patch.name,
      }))
  }

  setParameter(slotIndex: number, paramId: number, value: number): void {
    const patch = this.patches.get(this.activeSlot)
    if (!patch) {
      return
    }
    const slot = patch.effects.find((item) => item.slotIndex === slotIndex)
    if (!slot) {
      return
    }
    const param = slot.parameters.find((item) => Number(item.id) === paramId)
    if (param) {
      param.value = Math.min(param.max, Math.max(param.min, value))
    }
  }

  toggleBypass(slotIndex: number, bypassed: boolean): void {
    const patch = this.patches.get(this.activeSlot)
    if (!patch) {
      return
    }
    const slot = patch.effects.find((item) => item.slotIndex === slotIndex)
    if (slot) {
      slot.bypassed = bypassed
    }
  }

  async saveToFlash(patch: Patch): Promise<void> {
    const saved: Patch = {
      ...clonePatch(patch),
      name: normalizePatchName(patch.name),
      isDirty: false,
    }
    this.patches.set(saved.slotNumber, saved)
    this.activeSlot = saved.slotNumber
    this.emit({
      type: 'FLASH_SAVED',
      payload: {
        slotNumber: saved.slotNumber,
        name: saved.name,
      },
    })
  }

  async sendAiPrompt(prompt: string): Promise<void> {
    this.emit({
      type: 'AI_LOG',
      payload: {
        source: 'SYSTEM',
        text: 'Carregando skill guitar_tone_engine (setup Epiphone LP + Borne Strike 30)...',
        activeSkill: 'guitar_tone_engine',
        isProcessing: true,
      },
    })

    const isSiamesePrompt = /siamese|pumpkins|muff/i.test(prompt)

    if (isSiamesePrompt) {
      const timer = setTimeout(() => {
        this.timers.delete(timer)
        const updatedPatch: Patch = {
          slotNumber: this.activeSlot,
          name: normalizePatchName('SIAMESE DR'),
          effects: createSiameseDreamEffects(),
          isDirty: true,
        }
        this.patches.set(this.activeSlot, clonePatch(updatedPatch))

        this.emit({
          type: 'PATCH_UPDATED',
          payload: {
            patch: clonePatch(updatedPatch),
            updatedParamKeys: ['1-0', '1-1', '1-3', '2-2', '2-5', '2-6'],
          },
        })

        this.emit({
          type: 'AI_LOG',
          payload: {
            source: 'AI',
            text: 'Timbre Siamese Dream aplicado: NYC_MUFF (Big Muff Pi) empurrando MS_800 com médios em 74 e unity gain seguro (VOL 78).',
            activeSkill: null,
            isProcessing: false,
          },
        })
      }, 600)
      this.timers.add(timer)
      return
    }

    const timer = setTimeout(() => {
      this.timers.delete(timer)
      const current = this.patches.get(this.activeSlot)
      const ampSlot = current?.effects.find((item) => item.category === 'AMP')
      const driveSlot = current?.effects.find((item) => item.category === 'DRIVE')

      if (driveSlot) {
        this.setParameter(driveSlot.slotIndex, 2, 68)
        this.emit({
          type: 'PARAMETER_CHANGED',
          payload: {
            slotIndex: driveSlot.slotIndex,
            paramId: 2,
            value: 68,
            fromAi: true,
          },
        })
      }

      if (ampSlot) {
        this.setParameter(ampSlot.slotIndex, 5, 72)
        this.emit({
          type: 'PARAMETER_CHANGED',
          payload: {
            slotIndex: ampSlot.slotIndex,
            paramId: 5,
            value: 72,
            fromAi: true,
          },
        })
      }

      this.emit({
        type: 'AI_LOG',
        payload: {
          source: 'AI',
          text: 'Parâmetros refinados ao vivo via SysEx 0x31 respeitando gain staging seguro e falante de 8".',
          activeSkill: null,
          isProcessing: false,
        },
      })
    }, 450)
    this.timers.add(timer)
  }

  private emit(event: WsIncomingEvent): void {
    this.listener?.(event)
  }
}
