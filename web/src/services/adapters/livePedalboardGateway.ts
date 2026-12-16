import type { Patch } from '../../domain/entities/patch'
import type {
  IPedalboardGateway,
  PresetSummary,
  WsIncomingEvent,
} from '../ports/pedalboardGateway'

const THROTTLE_MS = 40
const INITIAL_RECONNECT_MS = 1000
const MAX_RECONNECT_MS = 10000

interface ThrottleEntry {
  lastSentAt: number
  pendingValue: number | null
  timer: ReturnType<typeof setTimeout> | null
}

export class LivePedalboardGateway implements IPedalboardGateway {
  private socket: WebSocket | null = null
  private listener: ((event: WsIncomingEvent) => void) | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectDelayMs = INITIAL_RECONNECT_MS
  private manuallyDisconnected = false
  private paramThrottles = new Map<string, ThrottleEntry>()

  private readonly apiBaseUrl: string
  private readonly wsUrl: string

  constructor(apiBaseUrl = '/api', wsUrl?: string) {
    this.apiBaseUrl = apiBaseUrl
    this.wsUrl = wsUrl ?? this.resolveDefaultWsUrl()
  }

  connect(onEvent: (event: WsIncomingEvent) => void): void {
    this.listener = onEvent
    this.manuallyDisconnected = false
    this.openSocket()
  }

  disconnect(): void {
    this.manuallyDisconnected = true
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    for (const entry of this.paramThrottles.values()) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer)
      }
    }
    this.paramThrottles.clear()

    if (this.socket) {
      this.socket.onopen = null
      this.socket.onmessage = null
      this.socket.onerror = null
      this.socket.onclose = null
      this.socket.close()
      this.socket = null
    }
    this.listener = null
  }

  async getPatch(slotNumber: number): Promise<Patch> {
    const response = await fetch(`${this.apiBaseUrl}/patches/${slotNumber}`)
    if (!response.ok) {
      throw new Error(`Falha ao carregar slot ${slotNumber} (${response.status}).`)
    }
    return (await response.json()) as Patch
  }

  async listPresets(): Promise<PresetSummary[]> {
    const response = await fetch(`${this.apiBaseUrl}/presets`)
    if (!response.ok) {
      throw new Error(`Falha ao listar presets (${response.status}).`)
    }
    return (await response.json()) as PresetSummary[]
  }

  setParameter(slotIndex: number, paramId: number, value: number): void {
    const key = `${slotIndex}-${paramId}`
    const now = Date.now()
    let entry = this.paramThrottles.get(key)

    if (!entry) {
      entry = { lastSentAt: 0, pendingValue: null, timer: null }
      this.paramThrottles.set(key, entry)
    }

    const elapsed = now - entry.lastSentAt
    if (elapsed >= THROTTLE_MS) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer)
        entry.timer = null
      }
      entry.pendingValue = null
      entry.lastSentAt = now
      this.sendWsMessage({
        type: 'SET_PARAMETER',
        payload: { slotIndex, paramId, value },
      })
      return
    }

    entry.pendingValue = value
    if (entry.timer === null) {
      const remaining = THROTTLE_MS - elapsed
      entry.timer = setTimeout(() => {
        const current = this.paramThrottles.get(key)
        if (!current) {
          return
        }
        current.timer = null
        if (current.pendingValue !== null) {
          const valToSend = current.pendingValue
          current.pendingValue = null
          current.lastSentAt = Date.now()
          this.sendWsMessage({
            type: 'SET_PARAMETER',
            payload: { slotIndex, paramId, value: valToSend },
          })
        }
      }, remaining)
    }
  }

  toggleBypass(slotIndex: number, bypassed: boolean): void {
    this.sendWsMessage({
      type: 'TOGGLE_BYPASS',
      payload: { slotIndex, bypassed },
    })
  }

  async saveToFlash(patch: Patch): Promise<void> {
    const response = await fetch(`${this.apiBaseUrl}/patches/${patch.slotNumber}/flash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    if (!response.ok) {
      throw new Error(`Falha ao gravar slot ${patch.slotNumber} na Flash (${response.status}).`)
    }
  }

  async sendAiPrompt(prompt: string, activeSlot?: number): Promise<void> {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 30_000)
    let response: Response
    try {
      response = await fetch(`${this.apiBaseUrl}/ai/prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          prompt,
          ...(activeSlot !== undefined ? { active_slot: activeSlot, slot: activeSlot } : {}),
        }),
      })
    } finally {
      clearTimeout(timeoutId)
    }
    if (!response.ok) {
      throw new Error(`Falha ao enviar prompt para o backend (${response.status}).`)
    }

    // Fallback: se o WebSocket não estiver aberto no momento, ainda exibe o resumo retornado via HTTP
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      const data = (await response.json()) as { summary?: string; status?: string }
      if (data.summary) {
        this.listener?.({
          type: 'AI_LOG',
          payload: {
            source: data.status === 'error' ? 'SYSTEM' : 'AI',
            text: data.summary,
            activeSkill: null,
            isProcessing: false,
          },
        })
      }
    }
  }

  private resolveDefaultWsUrl(): string {
    if (typeof window !== 'undefined' && window.location) {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      return `${protocol}//${window.location.host}/ws`
    }
    return 'ws://localhost:8000/ws'
  }

  private openSocket(): void {
    if (typeof WebSocket === 'undefined') {
      return
    }

    const ws = new WebSocket(this.wsUrl)
    this.socket = ws

    ws.onopen = () => {
      this.reconnectDelayMs = INITIAL_RECONNECT_MS
      this.listener?.({
        type: 'MIDI_STATUS',
        payload: {
          midiConnected: false,
          wsConnected: true,
          message: 'WS CONNECTED',
        },
      })
    }

    ws.onmessage = (event: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(event.data) as WsIncomingEvent
        this.listener?.(parsed)
      } catch {
        // Ignore malformed non-JSON frames
      }
    }

    ws.onerror = () => {
      this.listener?.({
        type: 'MIDI_STATUS',
        payload: {
          midiConnected: false,
          wsConnected: false,
          message: 'WS ERROR',
        },
      })
    }

    ws.onclose = () => {
      this.socket = null
      this.listener?.({
        type: 'MIDI_STATUS',
        payload: {
          midiConnected: false,
          wsConnected: false,
          message: 'WS DISCONNECTED',
        },
      })
      if (!this.manuallyDisconnected) {
        this.scheduleReconnect()
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) {
      return
    }
    const delay = this.reconnectDelayMs
    this.reconnectDelayMs = Math.min(MAX_RECONNECT_MS, this.reconnectDelayMs * 2)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.manuallyDisconnected) {
        this.openSocket()
      }
    }, delay)
  }

  private sendWsMessage(message: unknown): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message))
    }
  }
}
