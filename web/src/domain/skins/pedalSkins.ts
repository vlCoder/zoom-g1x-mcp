import type { EffectCategory } from '../entities/patch'

export interface PedalSkin {
  bodyBg: string
  bodyBorderLight: string
  bodyBorderDark: string
  accentPanelBg?: string
  labelColor: string
  ledColor: string
  knobColor: string
}

const CATEGORY_SKINS: Record<EffectCategory, PedalSkin> = {
  DYNAMICS: {
    bodyBg: '#334155',
    bodyBorderLight: '#64748B',
    bodyBorderDark: '#0F172A',
    labelColor: '#E2E8F0',
    ledColor: '#38BDF8',
    knobColor: '#0F172A',
  },
  DRIVE: {
    bodyBg: '#D97706',
    bodyBorderLight: '#FBBF24',
    bodyBorderDark: '#78350F',
    labelColor: '#FFFBEB',
    ledColor: '#EF4444',
    knobColor: '#18181B',
  },
  AMP: {
    bodyBg: '#27272A',
    bodyBorderLight: '#52525B',
    bodyBorderDark: '#09090B',
    accentPanelBg: '#B48A3E',
    labelColor: '#FDE68A',
    ledColor: '#F59E0B',
    knobColor: '#18181B',
  },
  CABINET: {
    bodyBg: '#292524',
    bodyBorderLight: '#57534E',
    bodyBorderDark: '#0C0A09',
    accentPanelBg: '#1C1917',
    labelColor: '#D6D3D1',
    ledColor: '#F97316',
    knobColor: '#1C1917',
  },
  MODULATION: {
    bodyBg: '#1D4ED8',
    bodyBorderLight: '#60A5FA',
    bodyBorderDark: '#1E3A8A',
    labelColor: '#EFF6FF',
    ledColor: '#38BDF8',
    knobColor: '#0F172A',
  },
  DELAY_REVERB: {
    bodyBg: '#6D28D9',
    bodyBorderLight: '#A78BFA',
    bodyBorderDark: '#3B0764',
    labelColor: '#F5F3FF',
    ledColor: '#C084FC',
    knobColor: '#18181B',
  },
}

const CUSTOM_EFFECT_SKINS: Record<string, PedalSkin> = {
  NYC_MUFF: {
    bodyBg: '#C4C8CC',
    bodyBorderLight: '#E5E7EB',
    bodyBorderDark: '#6B7280',
    accentPanelBg: '#16161A',
    labelColor: '#F87171',
    ledColor: '#EF4444',
    knobColor: '#18181B',
  },
  TS_DRIVE: {
    bodyBg: '#16A34A',
    bodyBorderLight: '#4ADE80',
    bodyBorderDark: '#14532D',
    labelColor: '#ECFDF5',
    ledColor: '#EF4444',
    knobColor: '#111827',
  },
  GT_GEQ7: {
    bodyBg: '#E4E4E7',
    bodyBorderLight: '#FAFAFA',
    bodyBorderDark: '#71717A',
    accentPanelBg: '#18181B',
    labelColor: '#38BDF8',
    ledColor: '#EF4444',
    knobColor: '#27272A',
  },
}

export function resolvePedalSkin(
  effectId: string,
  category: EffectCategory,
): PedalSkin {
  const customSkin = CUSTOM_EFFECT_SKINS[effectId.toUpperCase()]
  if (customSkin) {
    return customSkin
  }
  return CATEGORY_SKINS[category]
}
