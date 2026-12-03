import type { Patch } from '../../domain/entities/patch'

const STORAGE_KEY = 'zoom-g1x-mcp:offline-patches:v1'

export interface OfflineStagedPatch {
  patch: Patch
  pendingSync: true
  updatedAt: string
}

type OfflinePatchMap = Record<string, OfflineStagedPatch>

function readStorageMap(): OfflinePatchMap {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {}
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {}
    }
    const parsed = JSON.parse(raw) as OfflinePatchMap
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStorageMap(map: OfflinePatchMap): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Ignore quota or storage disabled errors gracefully
  }
}

export function getPendingSyncSlots(): number[] {
  const map = readStorageMap()
  return Object.values(map)
    .filter((entry) => entry.pendingSync)
    .map((entry) => entry.patch.slotNumber)
    .sort((a, b) => a - b)
}

export function getOfflinePatch(slotNumber: number): OfflineStagedPatch | null {
  const map = readStorageMap()
  return map[String(slotNumber)] ?? null
}

export function getAllOfflinePatches(): OfflineStagedPatch[] {
  const map = readStorageMap()
  return Object.values(map)
    .filter((entry) => entry.pendingSync)
    .sort((a, b) => a.patch.slotNumber - b.patch.slotNumber)
}

export function saveOfflinePatch(patch: Patch): number[] {
  const map = readStorageMap()
  map[String(patch.slotNumber)] = {
    patch: {
      ...patch,
      isDirty: true,
    },
    pendingSync: true,
    updatedAt: new Date().toISOString(),
  }
  writeStorageMap(map)
  return getPendingSyncSlots()
}

export function removeOfflinePatch(slotNumber: number): number[] {
  const map = readStorageMap()
  delete map[String(slotNumber)]
  writeStorageMap(map)
  return getPendingSyncSlots()
}

export function clearOfflinePatches(): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
}
