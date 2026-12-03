import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetPedalboardStore, usePedalboardStore } from '../usePedalboardStore'

describe('usePedalboardStore (MockPedalboardGateway)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetPedalboardStore(true)
  })

  afterEach(() => {
    resetPedalboardStore(true)
    vi.useRealTimers()
  })

  it('initializes with MockPedalboardGateway and loads slot 17 (OCEAN AVE) + presets 10..25', async () => {
    await usePedalboardStore.getState().initialize()

    const state = usePedalboardStore.getState()
    expect(state.isMockMode).toBe(true)
    expect(state.midiConnected).toBe(true)
    expect(state.wsConnected).toBe(true)
    expect(state.presets).toHaveLength(16)
    expect(state.presets[0]?.slotNumber).toBe(10)
    expect(state.presets[15]?.slotNumber).toBe(25)

    expect(state.currentPatch).not.toBeNull()
    expect(state.currentPatch?.slotNumber).toBe(17)
    expect(state.currentPatch?.name).toBe('OCEAN AVE ')
    expect(state.currentPatch?.effects).toHaveLength(5)
    expect(state.currentPatch?.effects.map((e) => e.effectId)).toEqual([
      'ZNR',
      'TS_DRIVE',
      'RECTI_ORG',
      'MS4X12',
      'CHORUS',
    ])
  })

  it('optimistically updates knob values, sets isDirty=true, and updates lastTelemetryMsg', async () => {
    await usePedalboardStore.getState().initialize()

    usePedalboardStore.getState().changeKnobValue(2, 5, 74)

    const state = usePedalboardStore.getState()
    const recti = state.currentPatch?.effects.find((e) => e.slotIndex === 2)
    const gainParam = recti?.parameters.find((p) => Number(p.id) === 5)

    expect(gainParam?.value).toBe(74)
    expect(state.currentPatch?.isDirty).toBe(true)
    expect(state.lastTelemetryMsg).toBe('0x31 Slot 17 Param 5 = 74')
  })

  it('handles submitAiPrompt for Siamese Dream by loading NYC_MUFF, highlighting knobs, and logging AI steps', async () => {
    await usePedalboardStore.getState().initialize()

    await usePedalboardStore
      .getState()
      .submitAiPrompt('Quero um timbre Siamese Dream do Smashing Pumpkins com Big Muff')

    const midState = usePedalboardStore.getState()
    expect(midState.isAiProcessing).toBe(true)
    expect(midState.activeSkill).toBe('guitar_tone_engine')
    expect(midState.aiLogs.some((log) => log.source === 'USER')).toBe(true)
    expect(
      midState.aiLogs.some(
        (log) => log.source === 'SYSTEM' && log.text.includes('guitar_tone_engine'),
      ),
    ).toBe(true)

    await vi.advanceTimersByTimeAsync(600)

    const updatedState = usePedalboardStore.getState()
    expect(updatedState.isAiProcessing).toBe(false)
    expect(updatedState.activeSkill).toBeNull()
    expect(updatedState.currentPatch?.name).toBe('SIAMESE DR')
    expect(updatedState.currentPatch?.effects[1]?.effectId).toBe('NYC_MUFF')
    expect(updatedState.currentPatch?.effects[2]?.effectId).toBe('MS_800')
    expect(updatedState.recentlyAiUpdatedParams['1-0']).toBe(true)
    expect(
      updatedState.aiLogs.some(
        (log) => log.source === 'AI' && log.text.includes('NYC_MUFF'),
      ),
    ).toBe(true)

    // Highlight clears automatically after 800ms
    await vi.advanceTimersByTimeAsync(800)
    expect(usePedalboardStore.getState().recentlyAiUpdatedParams['1-0']).toBeUndefined()
  })

  it('normalizes patch names, wraps slots via clampSlotNumber, and clears isDirty after saveCurrentPatchToFlash', async () => {
    await usePedalboardStore.getState().initialize()

    usePedalboardStore.getState().updatePatchName('blink 182!')
    expect(usePedalboardStore.getState().currentPatch?.name).toBe('BLINK 182!')
    expect(usePedalboardStore.getState().currentPatch?.isDirty).toBe(true)

    await usePedalboardStore.getState().saveCurrentPatchToFlash()
    expect(usePedalboardStore.getState().currentPatch?.isDirty).toBe(false)

    await usePedalboardStore.getState().selectSlot(60)
    expect(usePedalboardStore.getState().currentPatch?.slotNumber).toBe(10)
  })

  it('stages offline edits in localStorage as pendingSync and clears them on pushPendingPatchesToPedal', async () => {
    await usePedalboardStore.getState().initialize()

    // Edit slot 17 in MOCK mode -> staged in localStorage
    usePedalboardStore.getState().updatePatchName('BMTH DROP')
    usePedalboardStore.getState().changeKnobValue(1, 1, 1) // BOOST ON

    expect(usePedalboardStore.getState().pendingSyncSlots).toEqual([17])

    // Reloading in MOCK mode preserves staged patch from localStorage
    resetPedalboardStore(true, false)
    await usePedalboardStore.getState().initialize()
    expect(usePedalboardStore.getState().pendingSyncSlots).toEqual([17])
    expect(usePedalboardStore.getState().currentPatch?.name).toBe('BMTH DROP ')

    // Push pending patches via saveToFlash (0x45) clears pendingSyncSlots
    await usePedalboardStore.getState().pushPendingPatchesToPedal()
    expect(usePedalboardStore.getState().pendingSyncSlots).toEqual([])
    expect(usePedalboardStore.getState().lastTelemetryMsg).toContain('0x45 PUSHED 1 PATCH(ES)')
  })
})
