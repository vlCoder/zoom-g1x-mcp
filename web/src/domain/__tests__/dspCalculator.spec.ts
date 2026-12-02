import { describe, expect, it } from 'vitest'
import type { ChainSlotIndex, EffectSlot } from '../entities/patch'
import { calculateDspLoad, canAddEffect } from '../rules/dspCalculator'

function makeEffect(slotIndex: ChainSlotIndex, dspCost: number, bypassed = false): EffectSlot {
  return {
    slotIndex,
    effectId: `EFF_${slotIndex}`,
    name: `Effect ${slotIndex}`,
    category: 'DRIVE',
    bypassed,
    dspCost,
    parameters: [],
  }
}

describe('dspCalculator', () => {
  it('returns 0% load and NORMAL status for an empty chain', () => {
    expect(calculateDspLoad([])).toEqual({
      totalPercentage: 0,
      remainingPercentage: 100,
      status: 'NORMAL',
    })
  })

  it('returns NORMAL status when total DSP is below 80%', () => {
    const chain = [makeEffect(0, 8), makeEffect(1, 14), makeEffect(2, 38)]
    expect(calculateDspLoad(chain)).toEqual({
      totalPercentage: 60,
      remainingPercentage: 40,
      status: 'NORMAL',
    })
  })

  it('returns WARNING status when total DSP is between 80% and 100% inclusive', () => {
    const at80 = [makeEffect(0, 42), makeEffect(1, 38)]
    expect(calculateDspLoad(at80)).toEqual({
      totalPercentage: 80,
      remainingPercentage: 20,
      status: 'WARNING',
    })

    const at100 = [makeEffect(0, 42), makeEffect(1, 38), makeEffect(2, 20)]
    expect(calculateDspLoad(at100)).toEqual({
      totalPercentage: 100,
      remainingPercentage: 0,
      status: 'WARNING',
    })
  })

  it('returns OVERLOAD status and clamps remainingPercentage at 0 when exceeding 100%', () => {
    const overloaded = [makeEffect(0, 42), makeEffect(1, 42), makeEffect(2, 22)]
    expect(calculateDspLoad(overloaded)).toEqual({
      totalPercentage: 106,
      remainingPercentage: 0,
      status: 'OVERLOAD',
    })
  })

  it('still counts DSP cost for bypassed effects loaded in the chain', () => {
    const chain = [makeEffect(0, 42, true), makeEffect(1, 22, false)]
    expect(calculateDspLoad(chain).totalPercentage).toBe(64)
  })

  it('checks whether a new effect fits within the 100% DSP budget', () => {
    const oceanAveChain = [
      makeEffect(0, 8),
      makeEffect(1, 14),
      makeEffect(2, 42),
      makeEffect(3, 22),
    ] // 86% DSP

    expect(canAddEffect(oceanAveChain, 12)).toBe(true) // 98%
    expect(canAddEffect(oceanAveChain, 14)).toBe(true) // 100%
    expect(canAddEffect(oceanAveChain, 16)).toBe(false) // 102%
    expect(canAddEffect(oceanAveChain, -5)).toBe(false)
  })
})
