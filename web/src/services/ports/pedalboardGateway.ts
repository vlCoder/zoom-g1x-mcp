import type { Patch } from '../../domain/entities/patch'

export interface PresetSummary {
  slotNumber: number
  name: string
}

export type AiLogSource = 'USER' | 'AI' | 'SYSTEM'

export type WsIncomingEvent =
  | {
      type: 'PATCH_UPDATED'
      payload: {
        patch: Patch
        updatedParamKeys?: string[]
      }
    }
  | {
      type: 'PARAMETER_CHANGED'
      payload: {
        slotIndex: number
        paramId: number
        value: number
        fromAi?: boolean
      }
    }
  | {
      type: 'AI_LOG'
      payload: {
        source: AiLogSource
        text: string
        activeSkill?: string | null
        isProcessing?: boolean
      }
    }
  | {
      type: 'MIDI_STATUS'
      payload: {
        midiConnected: boolean
        wsConnected?: boolean
        message?: string
      }
    }
  | {
      type: 'FLASH_SAVED'
      payload: {
        slotNumber: number
        name: string
      }
    }
  | {
      type: 'SLOTS_MUTATED'
      payload: {
        patches: Patch[]
        telemetryMsg: string
      }
    }

export interface IPedalboardGateway {
  connect(onEvent: (event: WsIncomingEvent) => void): void
  disconnect(): void
  getPatch(slotNumber: number): Promise<Patch>
  listPresets(): Promise<PresetSummary[]>
  /** Live MIDI parameter update (SysEx 0x31). */
  setParameter(slotIndex: number, paramId: number, value: number): void
  toggleBypass(slotIndex: number, bypassed: boolean): void
  /** Permanent Flash persistence (SysEx 0x45). */
  saveToFlash(patch: Patch): Promise<void>
  /** Sends natural-language command/prompt to the MCP/FastAPI backend. */
  sendAiPrompt(prompt: string, activeSlot?: number): Promise<void>
}
