import { describe, expect, it } from 'vitest'
import { resolveConnectionHealth } from '../rules/connectionHealth'

describe('connectionHealth', () => {
  it('reports SIMULATOR MODE in mock mode regardless of socket flags', () => {
    expect(
      resolveConnectionHealth({ isMockMode: true, wsConnected: false, midiConnected: false }),
    ).toEqual({ level: 'SIMULATOR', label: 'SIMULATOR MODE' })
  })

  it('never reports green when the server/WebSocket is offline', () => {
    expect(
      resolveConnectionHealth({ isMockMode: false, wsConnected: false, midiConnected: true }),
    ).toEqual({ level: 'SERVER_OFFLINE', label: 'SERVER OFFLINE (Port 8000)' })
  })

  it('reports API OK • PEDAL UNPLUGGED when server is up but MIDI is missing', () => {
    expect(
      resolveConnectionHealth({ isMockMode: false, wsConnected: true, midiConnected: false }),
    ).toEqual({ level: 'PEDAL_UNPLUGGED', label: 'API OK • PEDAL UNPLUGGED' })
  })

  it('reports USB LIVE • ZOOM G1X only when server and pedal are both connected', () => {
    expect(
      resolveConnectionHealth({ isMockMode: false, wsConnected: true, midiConnected: true }),
    ).toEqual({ level: 'LIVE_OK', label: 'USB LIVE • ZOOM G1X' })
  })
})
