import { describe, expect, it } from 'vitest'
import {
  computeCrc32,
  computeZoomInvertedCrc32,
  computeZoomPatchChecksumBytes,
  parseZptcToPatch,
  sanitizePatchFilename,
  serializePatchToZptc,
  type PatchConfig,
} from '../zptcCodec'

const SAMPLE_PATCH: PatchConfig = {
  slotNumber: 17,
  name: 'OCEAN AVE ',
  isDirty: false,
  effects: [
    {
      slotIndex: 0,
      effectId: 'ZNR',
      name: 'ZNR',
      category: 'DYNAMICS',
      bypassed: false,
      dspCost: 8,
      parameters: [
        { id: '0', name: 'DETCT', value: 1, min: 0, max: 1, defaultValue: 0 },
        { id: '1', name: 'DEPTH', value: 100, min: 0, max: 100, defaultValue: 100 },
        { id: '2', name: 'THRSH', value: 35, min: 0, max: 100, defaultValue: 30 },
        { id: '3', name: 'DECAY', value: 12, min: 0, max: 100, defaultValue: 0 },
      ],
    },
    {
      slotIndex: 1,
      effectId: 'TS_DRIVE',
      name: 'TS Drive',
      category: 'DRIVE',
      bypassed: true,
      dspCost: 14,
      parameters: [
        { id: '0', name: 'GAIN', value: 22, min: 0, max: 100, defaultValue: 10 },
        { id: '1', name: 'BOOST', value: 1, min: 0, max: 1, defaultValue: 0 },
        { id: '2', name: 'TONE', value: 70, min: 0, max: 100, defaultValue: 65 },
        { id: '3', name: 'VOL', value: 80, min: 0, max: 100, defaultValue: 75 },
      ],
    },
    {
      slotIndex: 2,
      effectId: 'RECTI_ORG',
      name: 'RECTI ORG',
      category: 'AMP',
      bypassed: false,
      dspCost: 42,
      parameters: [
        { id: '0', name: 'MODE', value: 1, min: 0, max: 1, defaultValue: 1 },
        { id: '1', name: 'BASS', value: 48, min: 0, max: 100, defaultValue: 46 },
        { id: '2', name: 'MID', value: 72, min: 0, max: 100, defaultValue: 70 },
        { id: '3', name: 'TREBLE', value: 66, min: 0, max: 100, defaultValue: 68 },
        { id: '4', name: 'PRES', value: 58, min: 0, max: 100, defaultValue: 55 },
        { id: '5', name: 'GAIN', value: 74, min: 0, max: 100, defaultValue: 65 },
        { id: '6', name: 'VOL', value: 82, min: 0, max: 100, defaultValue: 75 },
      ],
    },
    {
      slotIndex: 3,
      effectId: 'ANALOG_DELAY',
      name: 'AnalogDly',
      category: 'DELAY_REVERB',
      bypassed: false,
      dspCost: 16,
      parameters: [
        { id: '0', name: 'TIME', value: 480, min: 1, max: 3000, defaultValue: 320 },
        { id: '1', name: 'F_B', value: 38, min: 0, max: 100, defaultValue: 30 },
        { id: '2', name: 'MIX', value: 29, min: 0, max: 100, defaultValue: 25 },
        { id: '3', name: 'TAIL', value: 1, min: 0, max: 1, defaultValue: 1 },
      ],
    },
  ],
}

describe('zptcCodec', () => {
  it('serializes a patch to a valid 220-byte PTCF binary with expected header and chunks', () => {
    const bytes = serializePatchToZptc(SAMPLE_PATCH)

    expect(bytes.length).toBe(220)
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('PTCF')
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    expect(view.getUint32(4, true)).toBe(220)
    expect(String.fromCharCode(...bytes.subarray(26, 36))).toBe('OCEAN AVE ')
  })

  it('round-trips patch name, effects, parameters, and bypass state accurately', () => {
    const binary = serializePatchToZptc(SAMPLE_PATCH)
    const parsed = parseZptcToPatch(binary, 25)

    expect(parsed.slotNumber).toBe(25)
    expect(parsed.name).toBe('OCEAN AVE ')
    expect(parsed.isDirty).toBe(true)
    expect(parsed.effects).toHaveLength(4)

    expect(parsed.effects[0].effectId).toBe('ZNR')
    expect(parsed.effects[0].bypassed).toBe(false)
    expect(parsed.effects[0].parameters.map((p) => p.value)).toEqual([1, 100, 35, 12])

    expect(parsed.effects[1].effectId).toBe('TS_DRIVE')
    expect(parsed.effects[1].bypassed).toBe(true)
    expect(parsed.effects[1].parameters.map((p) => p.value)).toEqual([22, 1, 70, 80])

    expect(parsed.effects[2].effectId).toBe('RECTI_ORG')
    expect(parsed.effects[2].bypassed).toBe(false)
    expect(parsed.effects[2].parameters.map((p) => p.value)).toEqual([
      1, 48, 72, 66, 58, 74, 82,
    ])

    // 12-bit parameter TIME=480 (> 255) preserved properly
    expect(parsed.effects[3].effectId).toBe('ANALOG_DELAY')
    expect(parsed.effects[3].parameters.map((p) => p.value)).toEqual([480, 38, 29, 1])
  })

  it('computes standard IEEE CRC-32 and Zoom inverted CRC-32 correctly', () => {
    const check = new TextEncoder().encode('123456789')
    expect(computeCrc32(check)).toBe(0xcbf43926)
    expect(computeZoomInvertedCrc32(check)).toBe((~0xcbf43926) >>> 0)

    const binary = serializePatchToZptc(SAMPLE_PATCH)
    const checksumBytes = computeZoomPatchChecksumBytes(binary)
    expect(checksumBytes).toHaveLength(5)
    for (const byte of checksumBytes) {
      expect(byte).toBeLessThanOrEqual(0x7f)
    }
  })

  it('rejects files with invalid magic bytes, too-small size, or truncated EDTB', () => {
    expect(() => parseZptcToPatch(new Uint8Array(10), 17)).toThrow(/tamanho muito pequeno/i)

    const badMagic = new Uint8Array(220)
    badMagic.set([0x4e, 0x4f, 0x50, 0x45], 0) // "NOPE"
    expect(() => parseZptcToPatch(badMagic, 17)).toThrow(/PTCF/i)

    const valid = serializePatchToZptc(SAMPLE_PATCH)
    const truncated = valid.slice(0, 100)
    expect(() => parseZptcToPatch(truncated, 17)).toThrow(/corrompido/i)
  })

  it('sanitizes patch names into safe .zptc filenames', () => {
    expect(sanitizePatchFilename('OCEAN AVE ')).toBe('OCEAN_AVE.zptc')
    expect(sanitizePatchFilename('  my/patch:01! ')).toBe('MY_PATCH_01.zptc')
    expect(sanitizePatchFilename('   ')).toBe('ZOOM_PATCH.zptc')
  })
})
