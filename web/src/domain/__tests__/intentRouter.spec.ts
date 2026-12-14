import { beforeEach, describe, expect, it } from 'vitest'
import {
  classifyToneArchetype,
  derivePatchNameFromPrompt,
  extractSlotNumbers,
  extractTargetSlotsFromPrompt,
  OFFLINE_HELP_MESSAGE,
  parseSlotManagementIntent,
  validateWritableSlots,
} from '../rules/intentRouter'
import { getOfflinePatch } from '../../services/storage/offlinePatchStorage'
import {
  resetPedalboardStore,
  usePedalboardStore,
} from '../../store/usePedalboardStore'

describe('intentRouter (domain parser)', () => {
  it('extracts single slots and expands ranges (ao / a / até / -)', () => {
    expect(extractSlotNumbers('limpe os slots 10 ao 14')).toEqual([10, 11, 12, 13, 14])
    expect(extractSlotNumbers('zerar 12-15')).toEqual([12, 13, 14, 15])
    expect(extractSlotNumbers('grave o que está no slot 17 no slot 10 e 11')).toEqual([
      17, 10, 11,
    ])
    expect(extractTargetSlotsFromPrompt('grave no slot 10')).toEqual([10])
    expect(extractTargetSlotsFromPrompt('grave nos slots 10 e 11')).toEqual([10, 11])
    expect(extractTargetSlotsFromPrompt('crie um timbre clean')).toEqual([])
  })

  it('parses clear, copy, move, swap, and rename intents', () => {
    expect(parseSlotManagementIntent('apague o slot 28')).toEqual({
      operation: 'clear',
      slots: [28],
    })
    expect(parseSlotManagementIntent('copie o slot 17 para o slot 12')).toEqual({
      operation: 'copy',
      sourceSlot: 17,
      targetSlots: [12],
    })
    expect(parseSlotManagementIntent('mova o slot 17 para o slot 20')).toEqual({
      operation: 'move',
      sourceSlot: 17,
      targetSlot: 20,
    })
    expect(parseSlotManagementIntent('troque o slot 12 com o 17')).toEqual({
      operation: 'swap',
      slotA: 12,
      slotB: 17,
    })
    expect(parseSlotManagementIntent('renomeie o slot 17 para BLINK 182')).toEqual({
      operation: 'rename',
      slot: 17,
      newName: 'BLINK 182',
    })
  })

  it('blocks factory slots 0..9 and out-of-range slots', () => {
    expect(() => validateWritableSlots([0, 5])).toThrow(/0..9/i)
    expect(() => validateWritableSlots([60])).toThrow(/10 a 59/i)
    expect(() => validateWritableSlots([10, 17, 59])).not.toThrow()
  })

  it('classifies Foo Fighters Monkey Wrench and synthesizes custom names for unlisted bands', () => {
    expect(
      classifyToneArchetype(
        'crie um timbre igual ao do Foo Fighters na música Monkey Wrench',
      ),
    ).toEqual({
      archetype: 'FOO_FIGHTERS',
      patchName: 'MONKEY WRN',
    })

    const unlisted = classifyToneArchetype('crie um timbre estilo Queens of the Stone Age')
    expect(unlisted.patchName).not.toBe('OCEAN AVE ')
    expect(unlisted.patchName).toContain('QUEENS')
    expect(derivePatchNameFromPrompt('timbre do Nirvana Nevermind')).toBe('NIRVANA NE')
  })
})

describe('Offline SIM slot CRUD via usePedalboardStore', () => {
  beforeEach(async () => {
    resetPedalboardStore(true, true)
    await usePedalboardStore.getState().initialize()
  })

  it('clears a range of slots, updates presets, and stages PENDING SYNC', async () => {
    await usePedalboardStore.getState().submitAiPrompt('limpe os slots 10 ao 12')

    const state = usePedalboardStore.getState()
    expect(state.pendingSyncSlots).toEqual(expect.arrayContaining([10, 11, 12]))
    for (const slot of [10, 11, 12]) {
      const staged = getOfflinePatch(slot)
      expect(staged?.patch.name).toBe('EMPTY     ')
      expect(staged?.patch.effects).toHaveLength(0)
    }
    expect(state.lastTelemetryMsg).toContain('OFFLINE CLEAR')
  })

  it('copies a slot to multiple targets preserving effects and parameters', async () => {
    await usePedalboardStore
      .getState()
      .submitAiPrompt('grave o que está no slot 17 no slot 10 e 11')

    const state = usePedalboardStore.getState()
    expect(state.pendingSyncSlots).toEqual(expect.arrayContaining([10, 11]))
    expect(getOfflinePatch(10)?.patch.name).toBe('OCEAN AVE ')
    expect(getOfflinePatch(10)?.patch.effects).toHaveLength(4)
    expect(getOfflinePatch(11)?.patch.name).toBe('OCEAN AVE ')
    expect(state.presets.find((p) => p.slotNumber === 10)?.name).toBe('OCEAN AVE ')
  })

  it('moves active slot 17 to slot 20 and clears slot 17 immediately on screen', async () => {
    await usePedalboardStore.getState().submitAiPrompt('mova o slot 17 para o slot 20')

    const state = usePedalboardStore.getState()
    expect(state.currentPatch?.slotNumber).toBe(17)
    expect(state.currentPatch?.name).toBe('EMPTY     ')
    expect(state.currentPatch?.effects).toHaveLength(0)
    expect(getOfflinePatch(20)?.patch.name).toBe('OCEAN AVE ')
    expect(getOfflinePatch(20)?.patch.effects).toHaveLength(4)
    expect(state.pendingSyncSlots).toEqual(expect.arrayContaining([17, 20]))
  })

  it('swaps two slots preserving both patches', async () => {
    await usePedalboardStore.getState().submitAiPrompt('troque o slot 12 com o 17')

    const state = usePedalboardStore.getState()
    expect(state.currentPatch?.slotNumber).toBe(17)
    expect(state.currentPatch?.name).toBe('OASIS BASE')
    expect(getOfflinePatch(12)?.patch.name).toBe('OCEAN AVE ')
    expect(getOfflinePatch(17)?.patch.name).toBe('OASIS BASE')
  })

  it('renames a slot normalizing to 10-char ASCII uppercase without losing effects', async () => {
    await usePedalboardStore
      .getState()
      .submitAiPrompt('renomeie o slot 17 para blink 182')

    const state = usePedalboardStore.getState()
    expect(state.currentPatch?.name).toBe('BLINK 182 ')
    expect(state.currentPatch?.effects).toHaveLength(4)
    expect(state.pendingSyncSlots).toContain(17)
  })

  it('refuses factory slots (0..9) without mutating state', async () => {
    await usePedalboardStore.getState().submitAiPrompt('apague o slot 3')

    const state = usePedalboardStore.getState()
    expect(state.pendingSyncSlots).toHaveLength(0)
    expect(state.currentPatch?.name).toBe('OCEAN AVE ')
    expect(state.aiLogs.at(-1)?.text).toMatch(/protegidos contra gravação/i)
  })

  it('does not destructively overwrite active slot on unrecognized prompts', async () => {
    const beforeName = usePedalboardStore.getState().currentPatch?.name
    const beforeEffectsCount = usePedalboardStore.getState().currentPatch?.effects.length

    await usePedalboardStore.getState().submitAiPrompt('oi tudo bem, qual seu nome?')

    const state = usePedalboardStore.getState()
    expect(state.currentPatch?.name).toBe(beforeName)
    expect(state.currentPatch?.effects).toHaveLength(beforeEffectsCount ?? 0)
    expect(state.pendingSyncSlots).toHaveLength(0)
    expect(state.aiLogs.at(-1)?.text).toBe(OFFLINE_HELP_MESSAGE)
  })
})
