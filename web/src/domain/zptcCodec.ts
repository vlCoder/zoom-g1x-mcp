import type {
  ChainSlotIndex,
  EffectCategory,
  EffectParameter,
  EffectSlot,
  Patch,
} from './entities/patch'
import { clampSlotNumber, normalizePatchName } from './rules/chainRules'

export type PatchConfig = Patch

const PTCF_MAGIC = [0x50, 0x54, 0x43, 0x46] as const // "PTCF"
const TXJ1_TAG = [0x54, 0x58, 0x4a, 0x31] as const // "TXJ1"
const TXE1_TAG = [0x54, 0x58, 0x45, 0x31] as const // "TXE1"
const EDTB_TAG = [0x45, 0x44, 0x54, 0x42] as const // "EDTB"
const PPRM_TAG = [0x50, 0x50, 0x52, 0x4d] as const // "PPRM"

const PTCF_MIN_SIZE = 40
const MAX_SLOTS = 5
const EDTB_ENTRY_SIZE = 24
const G1X_FOUR_TARGET_MASK = 0x00000020
export const ZT2_PATCH_BUFFER_SIZE = 760

const DEFAULT_PPRM_DATA = new Uint8Array([
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xb2, 0x0c, 0x01, 0x00,
])

const EDTB_PARAM_BIT_WIDTHS = [12, 12, 12, 12, 12, 8, 8, 8] as const

interface CatalogParamSpec {
  name: string
  min: number
  max: number
  defaultValue: number
  index: number
}

interface CatalogEffectSpec {
  id: string
  zoomName: string
  zoomId: number
  category: EffectCategory
  dspCost: number
  params: readonly CatalogParamSpec[]
}

const EFFECTS_CATALOG: Record<string, CatalogEffectSpec> = {
  ZNR: {
    id: 'ZNR',
    zoomName: 'ZNR',
    zoomId: 0x01000040,
    category: 'DYNAMICS',
    dspCost: 8,
    params: [
      { name: 'DETCT', min: 0, max: 1, defaultValue: 0, index: 0 },
      { name: 'DEPTH', min: 0, max: 100, defaultValue: 100, index: 1 },
      { name: 'THRSH', min: 0, max: 100, defaultValue: 30, index: 2 },
      { name: 'DECAY', min: 0, max: 100, defaultValue: 0, index: 3 },
    ],
  },
  TS_DRIVE: {
    id: 'TS_DRIVE',
    zoomName: 'TS Drive',
    zoomId: 0x03000010,
    category: 'DRIVE',
    dspCost: 14,
    params: [
      { name: 'GAIN', min: 0, max: 100, defaultValue: 10, index: 0 },
      { name: 'BOOST', min: 0, max: 1, defaultValue: 0, index: 1 },
      { name: 'TONE', min: 0, max: 100, defaultValue: 65, index: 2 },
      { name: 'VOL', min: 0, max: 100, defaultValue: 75, index: 3 },
    ],
  },
  NYC_MUFF: {
    id: 'NYC_MUFF',
    zoomName: 'NYC Muff',
    zoomId: 0x030000d0,
    category: 'DRIVE',
    dspCost: 14,
    params: [
      { name: 'SUSTAIN', min: 0, max: 100, defaultValue: 75, index: 0 },
      { name: 'TONE', min: 0, max: 100, defaultValue: 55, index: 1 },
      { name: 'BAL', min: 0, max: 100, defaultValue: 100, index: 2 },
      { name: 'VOL', min: 0, max: 100, defaultValue: 75, index: 3 },
    ],
  },
  MS_800: {
    id: 'MS_800',
    zoomName: 'MS 800',
    zoomId: 0x04000011,
    category: 'AMP',
    dspCost: 38,
    params: [
      { name: 'INPUT', min: 0, max: 1, defaultValue: 1, index: 0 },
      { name: 'BASS', min: 0, max: 100, defaultValue: 50, index: 1 },
      { name: 'MID', min: 0, max: 100, defaultValue: 70, index: 2 },
      { name: 'TREBLE', min: 0, max: 100, defaultValue: 62, index: 3 },
      { name: 'PRES', min: 0, max: 100, defaultValue: 55, index: 4 },
      { name: 'GAIN', min: 0, max: 100, defaultValue: 60, index: 5 },
      { name: 'VOL', min: 0, max: 100, defaultValue: 75, index: 6 },
    ],
  },
  RECTI_ORG: {
    id: 'RECTI_ORG',
    zoomName: 'RECTI ORG',
    zoomId: 0x04000071,
    category: 'AMP',
    dspCost: 42,
    params: [
      { name: 'MODE', min: 0, max: 1, defaultValue: 1, index: 0 },
      { name: 'BASS', min: 0, max: 100, defaultValue: 46, index: 1 },
      { name: 'MID', min: 0, max: 100, defaultValue: 70, index: 2 },
      { name: 'TREBLE', min: 0, max: 100, defaultValue: 68, index: 3 },
      { name: 'PRES', min: 0, max: 100, defaultValue: 55, index: 4 },
      { name: 'GAIN', min: 0, max: 100, defaultValue: 65, index: 5 },
      { name: 'VOL', min: 0, max: 100, defaultValue: 75, index: 6 },
    ],
  },
  MS4X12: {
    id: 'MS4X12',
    zoomName: 'MS4x12',
    zoomId: 0x05000010,
    category: 'CABINET',
    dspCost: 22,
    params: [
      { name: 'MIC', min: 0, max: 1, defaultValue: 1, index: 0 },
      { name: 'D57_D421', min: 0, max: 100, defaultValue: 50, index: 1 },
      { name: 'HI', min: 0, max: 100, defaultValue: 55, index: 2 },
      { name: 'LO', min: 0, max: 100, defaultValue: 52, index: 3 },
    ],
  },
  CHORUS: {
    id: 'CHORUS',
    zoomName: 'Chorus',
    zoomId: 0x06000020,
    category: 'MODULATION',
    dspCost: 12,
    params: [
      { name: 'DEPTH', min: 0, max: 100, defaultValue: 35, index: 0 },
      { name: 'RATE', min: 1, max: 50, defaultValue: 25, index: 1 },
      { name: 'TONE', min: 0, max: 10, defaultValue: 5, index: 2 },
      { name: 'MIX', min: 0, max: 100, defaultValue: 35, index: 3 },
    ],
  },
  ANALOG_DELAY: {
    id: 'ANALOG_DELAY',
    zoomName: 'AnalogDly',
    zoomId: 0x08000021,
    category: 'DELAY_REVERB',
    dspCost: 16,
    params: [
      { name: 'TIME', min: 1, max: 3000, defaultValue: 320, index: 0 },
      { name: 'F_B', min: 0, max: 100, defaultValue: 30, index: 1 },
      { name: 'MIX', min: 0, max: 100, defaultValue: 25, index: 2 },
      { name: 'TAIL', min: 0, max: 1, defaultValue: 1, index: 3 },
    ],
  },
  AUTO_WAH: {
    id: 'AUTO_WAH',
    zoomName: 'AutoWah',
    zoomId: 0x02000010,
    category: 'MODULATION',
    dspCost: 10,
    params: [
      { name: 'MODE', min: 0, max: 1, defaultValue: 0, index: 0 },
      { name: 'SENSE', min: 1, max: 10, defaultValue: 5, index: 1 },
      { name: 'RESO', min: 0, max: 10, defaultValue: 5, index: 2 },
      { name: 'LEVEL', min: 0, max: 100, defaultValue: 80, index: 3 },
    ],
  },
  GT_GEQ7: {
    id: 'GT_GEQ7',
    zoomName: 'GT GEQ7',
    zoomId: 0x02000051,
    category: 'DYNAMICS',
    dspCost: 9,
    params: [
      { name: '100Hz', min: -12, max: 12, defaultValue: 0, index: 0 },
      { name: '200Hz', min: -12, max: 12, defaultValue: 0, index: 1 },
      { name: '400Hz', min: -12, max: 12, defaultValue: 0, index: 2 },
      { name: '800Hz', min: -12, max: 12, defaultValue: 0, index: 3 },
      { name: '1.6kHz', min: -12, max: 12, defaultValue: 0, index: 4 },
      { name: '3.2kHz', min: -12, max: 12, defaultValue: 0, index: 5 },
      { name: '6.4kHz', min: -12, max: 12, defaultValue: 0, index: 6 },
      { name: 'VOL', min: 0, max: 100, defaultValue: 80, index: 7 },
    ],
  },
}

const CATALOG_BY_ZOOM_ID = new Map<number, CatalogEffectSpec>(
  Object.values(EFFECTS_CATALOG).map((spec) => [spec.zoomId, spec]),
)

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let crc = i
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
    }
    table[i] = crc >>> 0
  }
  return table
})()

/** Standard IEEE 802.3 CRC-32 (matches Python's zlib.crc32). */
export function computeCrc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/**
 * Inverted CRC-32 used by the Zoom ZT2 / G1X Four SysEx 0x45 protocol:
 * `(~zlib.crc32(data)) & 0xFFFFFFFF`.
 */
export function computeZoomInvertedCrc32(data: Uint8Array): number {
  return (~computeCrc32(data)) >>> 0
}

/**
 * Encodes the inverted CRC-32 of a PTCF buffer (zero-padded to 760 bytes)
 * into the 5-byte 7-bit little-endian checksum used by Zoom G1X Four.
 */
export function computeZoomPatchChecksumBytes(ptcfBytes: Uint8Array): Uint8Array {
  const padded = new Uint8Array(ZT2_PATCH_BUFFER_SIZE)
  padded.set(ptcfBytes.subarray(0, ZT2_PATCH_BUFFER_SIZE))
  const crc = computeZoomInvertedCrc32(padded)
  const out = new Uint8Array(5)
  for (let i = 0; i < 5; i++) {
    out[i] = (crc >>> (7 * i)) & 0x7f
  }
  return out
}

function packEdtbEntry(
  zoomId: number,
  enabled: boolean,
  paramValues: readonly number[],
): Uint8Array {
  let value = enabled ? 1n : 0n
  value |= BigInt(zoomId & 0x0fffffff) << 1n

  let bitPos = 30n
  for (let i = 0; i < EDTB_PARAM_BIT_WIDTHS.length; i++) {
    const width = BigInt(EDTB_PARAM_BIT_WIDTHS[i])
    const pVal = i < paramValues.length ? Math.max(0, Math.trunc(paramValues[i])) : 0
    const mask = (1n << width) - 1n
    value |= (BigInt(pVal) & mask) << bitPos
    bitPos += width
  }

  const out = new Uint8Array(EDTB_ENTRY_SIZE)
  for (let i = 0; i < EDTB_ENTRY_SIZE; i++) {
    out[i] = Number((value >> BigInt(i * 8)) & 0xffn)
  }
  return out
}

function unpackEdtbEntry(entry: Uint8Array): {
  enabled: boolean
  zoomId: number
  rawParams: number[]
} {
  let value = 0n
  for (let i = 0; i < EDTB_ENTRY_SIZE; i++) {
    value |= BigInt(entry[i]) << BigInt(i * 8)
  }

  const enabled = (value & 1n) === 1n
  const zoomId = Number((value >> 1n) & 0x0fffffffn)

  const rawParams: number[] = []
  let bitPos = 30n
  for (let i = 0; i < EDTB_PARAM_BIT_WIDTHS.length; i++) {
    const width = BigInt(EDTB_PARAM_BIT_WIDTHS[i])
    const mask = (1n << width) - 1n
    rawParams.push(Number((value >> bitPos) & mask))
    bitPos += width
  }

  return { enabled, zoomId, rawParams }
}

function resolveZoomId(effectId: string): number {
  const spec = EFFECTS_CATALOG[effectId]
  if (spec) {
    return spec.zoomId
  }
  const match = /^FX_([0-9A-Fa-f]{8})$/.exec(effectId)
  if (match) {
    return Number.parseInt(match[1], 16)
  }
  return 0
}

function findChunkOffset(bytes: Uint8Array, tag: readonly number[]): number {
  const limit = bytes.length - tag.length
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === tag[0] &&
      bytes[i + 1] === tag[1] &&
      bytes[i + 2] === tag[2] &&
      bytes[i + 3] === tag[3]
    ) {
      return i
    }
  }
  return -1
}

function writeUint32LE(target: Uint8Array, offset: number, value: number): void {
  const view = new DataView(target.buffer, target.byteOffset, target.byteLength)
  view.setUint32(offset, value >>> 0, true)
}

function readUint32LE(source: Uint8Array, offset: number): number {
  const view = new DataView(source.buffer, source.byteOffset, source.byteLength)
  return view.getUint32(offset, true)
}

/**
 * Serializes a Patch into the official Zoom G1X Four PTCF (.zptc) binary format,
 * byte-compatible with `build_zptc_binary` in `src/midi_bridge.py`.
 */
export function serializePatchToZptc(patch: PatchConfig): Uint8Array {
  const normalizedName = normalizePatchName(patch.name)
  const effectIdsBuf = new Uint8Array(MAX_SLOTS * 4)
  const edtbBuf = new Uint8Array(MAX_SLOTS * EDTB_ENTRY_SIZE)

  for (let i = 0; i < MAX_SLOTS; i++) {
    const slotCfg = patch.effects[i]
    if (!slotCfg) {
      continue
    }
    const zoomId = resolveZoomId(slotCfg.effectId)
    writeUint32LE(effectIdsBuf, i * 4, zoomId)

    const paramValues = [0, 0, 0, 0, 0, 0, 0, 0]
    const spec = EFFECTS_CATALOG[slotCfg.effectId]
    if (spec) {
      for (const pSpec of spec.params) {
        const found = slotCfg.parameters.find(
          (p) => Number(p.id) === pSpec.index || p.name === pSpec.name,
        )
        const rawVal = found ? found.value : pSpec.defaultValue
        paramValues[pSpec.index] = pSpec.min < 0 ? rawVal - pSpec.min : rawVal
      }
    } else {
      for (const param of slotCfg.parameters) {
        const idx = Number(param.id)
        if (Number.isInteger(idx) && idx >= 0 && idx < 8) {
          paramValues[idx] = param.value
        }
      }
    }

    const packed = packEdtbEntry(zoomId, !slotCfg.bypassed, paramValues)
    edtbBuf.set(packed, i * EDTB_ENTRY_SIZE)
  }

  // Sub-chunks: TXJ1 (8B) + TXE1 (8B) + EDTB (8 + 120B) + PPRM (8 + 12B) = 164B
  const chunksSize = 8 + 8 + (8 + edtbBuf.length) + (8 + DEFAULT_PPRM_DATA.length)
  // Body: version(4) + maxSlots(4) + targetMask(4) + reserved(6) + name(10) + effectIds(20) + chunks
  const bodySize = 4 + 4 + 4 + 6 + 10 + effectIdsBuf.length + chunksSize
  const totalSize = 8 + bodySize
  const out = new Uint8Array(totalSize)

  let offset = 0
  out.set(PTCF_MAGIC, offset)
  offset += 4
  writeUint32LE(out, offset, totalSize)
  offset += 4

  writeUint32LE(out, offset, 1) // PTCF version
  offset += 4
  writeUint32LE(out, offset, MAX_SLOTS) // 5 native slots
  offset += 4
  writeUint32LE(out, offset, G1X_FOUR_TARGET_MASK) // 0x20 G1X Four
  offset += 4
  offset += 6 // 6 reserved zero bytes

  // 10-char ASCII patch name at offset 26..35
  for (let i = 0; i < 10; i++) {
    out[offset + i] = normalizedName.charCodeAt(i) & 0x7f
  }
  offset += 10

  // 5 x uint32 LE effect IDs
  out.set(effectIdsBuf, offset)
  offset += effectIdsBuf.length

  // TXJ1 (empty)
  out.set(TXJ1_TAG, offset)
  offset += 4
  writeUint32LE(out, offset, 0)
  offset += 4

  // TXE1 (empty)
  out.set(TXE1_TAG, offset)
  offset += 4
  writeUint32LE(out, offset, 0)
  offset += 4

  // EDTB
  out.set(EDTB_TAG, offset)
  offset += 4
  writeUint32LE(out, offset, edtbBuf.length)
  offset += 4
  out.set(edtbBuf, offset)
  offset += edtbBuf.length

  // PPRM
  out.set(PPRM_TAG, offset)
  offset += 4
  writeUint32LE(out, offset, DEFAULT_PPRM_DATA.length)
  offset += 4
  out.set(DEFAULT_PPRM_DATA, offset)

  return out
}

/**
 * Parses a Zoom G1X Four PTCF (.zptc) binary buffer into a `PatchConfig`
 * assigned to `targetSlot`. Throws descriptive errors on invalid/corrupted files.
 */
export function parseZptcToPatch(
  buffer: ArrayBuffer | Uint8Array,
  targetSlot: number,
): PatchConfig {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)

  if (bytes.length < PTCF_MIN_SIZE) {
    throw new Error(
      `Arquivo .zptc inválido: tamanho muito pequeno (${bytes.length} bytes; mínimo ${PTCF_MIN_SIZE}).`,
    )
  }

  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== PTCF_MAGIC[i]) {
      throw new Error(
        'Arquivo .zptc inválido: cabeçalho mágico "PTCF" não encontrado.',
      )
    }
  }

  const declaredSize = readUint32LE(bytes, 4)
  if (declaredSize < PTCF_MIN_SIZE || declaredSize > bytes.length) {
    throw new Error(
      `Arquivo .zptc corrompido: tamanho declarado (${declaredSize} bytes) incompatível com o buffer (${bytes.length} bytes).`,
    )
  }

  let rawName = ''
  for (let i = 26; i < 36; i++) {
    const code = bytes[i]
    rawName += code >= 0x20 && code <= 0x7e ? String.fromCharCode(code) : ' '
  }
  const name = normalizePatchName(rawName)

  const edtbPos = findChunkOffset(bytes, EDTB_TAG)
  if (edtbPos === -1 || edtbPos + 8 > bytes.length) {
    throw new Error('Arquivo .zptc inválido: bloco "EDTB" ausente ou truncado.')
  }

  const edtbLen = readUint32LE(bytes, edtbPos + 4)
  if (edtbLen < EDTB_ENTRY_SIZE || edtbPos + 8 + edtbLen > bytes.length) {
    throw new Error(
      `Arquivo .zptc corrompido: bloco "EDTB" truncado (${edtbLen} bytes).`,
    )
  }

  const edtbData = bytes.subarray(edtbPos + 8, edtbPos + 8 + edtbLen)
  const numEntries = Math.min(MAX_SLOTS, Math.floor(edtbData.length / EDTB_ENTRY_SIZE))
  const effects: EffectSlot[] = []

  for (let idx = 0; idx < numEntries; idx++) {
    const entry = edtbData.subarray(
      idx * EDTB_ENTRY_SIZE,
      (idx + 1) * EDTB_ENTRY_SIZE,
    )
    const { enabled, zoomId, rawParams } = unpackEdtbEntry(entry)

    // Ignore empty slots (0x0) and internal 1U amp placeholders (0x1)
    if (zoomId === 0x00000000 || zoomId === 0x00000001) {
      continue
    }

    const slotIdx = effects.length
    if (slotIdx >= MAX_SLOTS) {
      break
    }

    const spec = CATALOG_BY_ZOOM_ID.get(zoomId)
    if (spec) {
      const parameters: EffectParameter[] = spec.params.map((p) => {
        const rawVal = p.index < rawParams.length ? rawParams[p.index] : p.defaultValue
        const decodedVal =
          p.index < rawParams.length && p.min < 0 ? rawVal + p.min : rawVal
        return {
          id: String(p.index),
          name: p.name,
          value: decodedVal,
          min: p.min,
          max: p.max,
          defaultValue: p.defaultValue,
        }
      })
      effects.push({
        slotIndex: slotIdx as ChainSlotIndex,
        effectId: spec.id,
        name: spec.zoomName,
        category: spec.category,
        bypassed: !enabled,
        dspCost: spec.dspCost,
        parameters,
      })
    } else {
      const hexId = zoomId.toString(16).toUpperCase().padStart(8, '0')
      const parameters: EffectParameter[] = [0, 1, 2, 3].map((i) => ({
        id: String(i),
        name: `P${i + 1}`,
        value: rawParams[i] ?? 0,
        min: 0,
        max: 100,
        defaultValue: rawParams[i] ?? 0,
      }))
      effects.push({
        slotIndex: slotIdx as ChainSlotIndex,
        effectId: `FX_${hexId}`,
        name: `FX ${hexId}`,
        category: 'DYNAMICS',
        bypassed: !enabled,
        dspCost: 10,
        parameters,
      })
    }
  }

  return {
    slotNumber: clampSlotNumber(targetSlot),
    name,
    effects,
    isDirty: true,
  }
}

/** Sanitizes a patch name into a safe `.zptc` filename. */
export function sanitizePatchFilename(rawName: string): string {
  const cleaned = rawName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `${cleaned || 'ZOOM_PATCH'}.zptc`
}
