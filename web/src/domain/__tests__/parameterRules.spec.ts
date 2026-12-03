import { describe, expect, it } from 'vitest'
import type { EffectParameter } from '../entities/patch'
import { isBinaryParameter } from '../rules/parameterRules'

function makeParam(min: number, max: number): EffectParameter {
  return {
    id: '1',
    name: 'TEST',
    value: min,
    min,
    max,
    defaultValue: min,
  }
}

describe('parameterRules', () => {
  it('identifies binary 0/1 parameters as ToggleSwitch candidates', () => {
    expect(isBinaryParameter(makeParam(0, 1))).toBe(true)
    expect(isBinaryParameter(makeParam(1, 2))).toBe(true)
  })

  it('returns false for continuous range parameters', () => {
    expect(isBinaryParameter(makeParam(0, 100))).toBe(false)
    expect(isBinaryParameter(makeParam(0, 10))).toBe(false)
    expect(isBinaryParameter(makeParam(1, 50))).toBe(false)
    expect(isBinaryParameter(makeParam(1, 3000))).toBe(false)
  })
})
