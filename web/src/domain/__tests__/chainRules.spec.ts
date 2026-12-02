import { describe, expect, it } from 'vitest'
import type { ChainSlotIndex, EffectSlot } from '../entities/patch'
import {
  MAX_CHAIN_SLOTS,
  clampSlotNumber,
  hasAvailableSlot,
  normalizePatchName,
} from '../rules/chainRules'

function makeSlot(slotIndex: ChainSlotIndex): EffectSlot {
  return {
    slotIndex,
    effectId: `EFF_${slotIndex}`,
    name: `Effect ${slotIndex}`,
    category: 'DRIVE',
    bypassed: false,
    dspCost: 10,
    parameters: [],
  }
}

describe('chainRules', () => {
  it('enforces MAX_CHAIN_SLOTS = 5 in hasAvailableSlot', () => {
    expect(MAX_CHAIN_SLOTS).toBe(5)
    expect(hasAvailableSlot([])).toBe(true)
    expect(hasAvailableSlot([makeSlot(0), makeSlot(1), makeSlot(2), makeSlot(3)])).toBe(true)
    expect(
      hasAvailableSlot([makeSlot(0), makeSlot(1), makeSlot(2), makeSlot(3), makeSlot(4)]),
    ).toBe(false)
  })

  it('normalizes patch names to uppercase 10-char Zoom LCD strings', () => {
    expect(normalizePatchName('ocean ave')).toBe('OCEAN AVE ')
    expect(normalizePatchName('ocean ave')).toHaveLength(10)

    expect(normalizePatchName('Siamese Dream 93')).toBe('SIAMESE DR')
    expect(normalizePatchName('Siamese Dream 93')).toHaveLength(10)

    expect(normalizePatchName('café@100%!')).toBe('CAFE100!  ')
    expect(normalizePatchName('')).toBe('          ')
  })

  it('wraps slot numbers continuously within 10..59', () => {
    expect(clampSlotNumber(10)).toBe(10)
    expect(clampSlotNumber(17)).toBe(17)
    expect(clampSlotNumber(59)).toBe(59)
    expect(clampSlotNumber(60)).toBe(10)
    expect(clampSlotNumber(61)).toBe(11)
    expect(clampSlotNumber(9)).toBe(59)
    expect(clampSlotNumber(8)).toBe(58)
    expect(clampSlotNumber(110)).toBe(10)
  })
})
