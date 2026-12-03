export type ConnectionHealthLevel =
  | 'SIMULATOR'
  | 'SERVER_OFFLINE'
  | 'PEDAL_UNPLUGGED'
  | 'LIVE_OK'

export interface ConnectionHealthInput {
  isMockMode: boolean
  wsConnected: boolean
  midiConnected: boolean
}

export interface ConnectionHealth {
  level: ConnectionHealthLevel
  label: string
}

/**
 * Resolve o estado real de saúde da conexão. Nunca reporta LIVE_OK (verde)
 * se o WebSocket/API estiver indisponível.
 */
export function resolveConnectionHealth({
  isMockMode,
  wsConnected,
  midiConnected,
}: ConnectionHealthInput): ConnectionHealth {
  if (isMockMode) {
    return { level: 'SIMULATOR', label: 'SIMULATOR MODE' }
  }
  if (!wsConnected) {
    return { level: 'SERVER_OFFLINE', label: 'SERVER OFFLINE (Port 8000)' }
  }
  if (!midiConnected) {
    return { level: 'PEDAL_UNPLUGGED', label: 'API OK • PEDAL UNPLUGGED' }
  }
  return { level: 'LIVE_OK', label: 'USB LIVE • ZOOM G1X' }
}
