import type { EffectSlot } from '../entities/patch'

export const MAX_CHAIN_SLOTS = 5
export const MIN_PATCH_SLOT = 10
export const MAX_PATCH_SLOT = 59
export const PATCH_NAME_LENGTH = 10

const ZOOM_VALID_NAME_CHARS = /[^A-Z0-9 _\-/.+#&!()']/g

export function hasAvailableSlot(effects: readonly EffectSlot[]): boolean {
  return effects.length < MAX_CHAIN_SLOTS
}

export function normalizePatchName(rawName: string): string {
  const sanitized = rawName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(ZOOM_VALID_NAME_CHARS, '')

  return sanitized.slice(0, PATCH_NAME_LENGTH).padEnd(PATCH_NAME_LENGTH, ' ')
}

export function clampSlotNumber(slot: number): number {
  const span = MAX_PATCH_SLOT - MIN_PATCH_SLOT + 1
  const normalized = Math.trunc(slot)
  const offset = (((normalized - MIN_PATCH_SLOT) % span) + span) % span
  return MIN_PATCH_SLOT + offset
}
