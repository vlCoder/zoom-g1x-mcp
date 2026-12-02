export type EffectCategory =
  | 'DYNAMICS'
  | 'DRIVE'
  | 'AMP'
  | 'CABINET'
  | 'MODULATION'
  | 'DELAY_REVERB'

export type ChainSlotIndex = 0 | 1 | 2 | 3 | 4

export interface EffectParameter {
  id: string
  name: string
  value: number
  min: number
  max: number
  defaultValue: number
  unit?: string
}

export interface EffectSlot {
  slotIndex: ChainSlotIndex
  effectId: string
  name: string
  category: EffectCategory
  bypassed: boolean
  dspCost: number
  parameters: EffectParameter[]
}

export interface Patch {
  /** Real LCD slot number on Zoom G1X Four (10..59). */
  slotNumber: number
  /** Exact 10-character LCD patch name. */
  name: string
  effects: EffectSlot[]
  isDirty?: boolean
}
