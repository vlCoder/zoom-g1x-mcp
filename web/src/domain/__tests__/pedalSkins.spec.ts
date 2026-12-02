import { describe, expect, it } from 'vitest'
import type { EffectCategory } from '../entities/patch'
import { resolvePedalSkin } from '../skins/pedalSkins'

describe('pedalSkins', () => {
  it('resolves custom Big Muff Pi skin for NYC_MUFF', () => {
    const skin = resolvePedalSkin('NYC_MUFF', 'DRIVE')
    expect(skin.bodyBg).toBe('#C4C8CC')
    expect(skin.accentPanelBg).toBe('#16161A')
    expect(skin.labelColor).toBe('#F87171')
  })

  it('resolves custom Tube Screamer green skin for TS_DRIVE', () => {
    const skin = resolvePedalSkin('TS_DRIVE', 'DRIVE')
    expect(skin.bodyBg).toBe('#16A34A')
  })

  it('matches custom effect IDs case-insensitively', () => {
    expect(resolvePedalSkin('nyc_muff', 'DRIVE')).toEqual(resolvePedalSkin('NYC_MUFF', 'DRIVE'))
    expect(resolvePedalSkin('ts_drive', 'DRIVE')).toEqual(resolvePedalSkin('TS_DRIVE', 'DRIVE'))
  })

  it('falls back to category skins for every EffectCategory', () => {
    const categories: EffectCategory[] = [
      'DYNAMICS',
      'DRIVE',
      'AMP',
      'CABINET',
      'MODULATION',
      'DELAY_REVERB',
    ]

    for (const category of categories) {
      const skin = resolvePedalSkin('GENERIC_PEDAL', category)
      expect(skin.bodyBg).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(skin.bodyBorderLight).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(skin.bodyBorderDark).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(skin.labelColor).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(skin.ledColor).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(skin.knobColor).toMatch(/^#[0-9A-Fa-f]{6}$/)
    }
  })
})
