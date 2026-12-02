import type { EffectSlot } from '../entities/patch'

export const MAX_DSP_PERCENTAGE = 100
export const WARNING_DSP_THRESHOLD = 80

export type DspStatus = 'NORMAL' | 'WARNING' | 'OVERLOAD'

export interface DspReport {
  totalPercentage: number
  remainingPercentage: number
  status: DspStatus
}

export function calculateDspLoad(effects: readonly EffectSlot[]): DspReport {
  const totalPercentage = effects.reduce((sum, effect) => sum + effect.dspCost, 0)
  const remainingPercentage = Math.max(0, MAX_DSP_PERCENTAGE - totalPercentage)

  let status: DspStatus = 'NORMAL'
  if (totalPercentage > MAX_DSP_PERCENTAGE) {
    status = 'OVERLOAD'
  } else if (totalPercentage >= WARNING_DSP_THRESHOLD) {
    status = 'WARNING'
  }

  return {
    totalPercentage,
    remainingPercentage,
    status,
  }
}

export function canAddEffect(
  currentEffects: readonly EffectSlot[],
  newEffectDsp: number,
): boolean {
  if (newEffectDsp < 0) {
    return false
  }
  const { totalPercentage } = calculateDspLoad(currentEffects)
  return totalPercentage + newEffectDsp <= MAX_DSP_PERCENTAGE
}
