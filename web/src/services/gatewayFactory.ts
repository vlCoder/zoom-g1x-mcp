import { LivePedalboardGateway } from './adapters/livePedalboardGateway'
import { MockPedalboardGateway } from './adapters/mockPedalboardGateway'
import type { IPedalboardGateway } from './ports/pedalboardGateway'

export function isDefaultMockMode(): boolean {
  return import.meta.env.VITE_USE_MOCK !== 'false'
}

export function createPedalboardGateway(
  useMock: boolean = isDefaultMockMode(),
): IPedalboardGateway {
  return useMock ? new MockPedalboardGateway() : new LivePedalboardGateway()
}
