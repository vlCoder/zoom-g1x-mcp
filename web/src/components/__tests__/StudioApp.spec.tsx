import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { resetPedalboardStore } from '../../store/usePedalboardStore'

describe('StudioApp integration', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetPedalboardStore(true)
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    cleanup()
    resetPedalboardStore(true)
    vi.useRealTimers()
  })

  it('renders the 5 initial pedals (ZNR, TS_DRIVE, RECTI_ORG, MS4X12, CHORUS) without + ADD FX button', async () => {
    render(<App />)

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByTestId('pedal-ZNR')).toBeTruthy()
    expect(screen.getByTestId('pedal-TS_DRIVE')).toBeTruthy()
    expect(screen.getByTestId('pedal-RECTI_ORG')).toBeTruthy()
    expect(screen.getByTestId('pedal-MS4X12')).toBeTruthy()
    expect(screen.getByTestId('pedal-CHORUS')).toBeTruthy()

    expect(screen.queryByText('+ ADD FX')).toBeNull()
  })

  it('submits Smashing Pumpkins Siamese Dream prompt in AiMcpAssistant and renders NYC_MUFF pedal on screen', async () => {
    render(<App />)

    await act(async () => {
      await Promise.resolve()
    })

    const textarea = screen.getByLabelText(
      'Comando de timbre para o Assistente MCP',
    )
    const sendButton = screen.getByRole('button', { name: /send/i })

    fireEvent.change(textarea, {
      target: { value: 'Smashing Pumpkins Siamese Dream' },
    })
    fireEvent.click(sendButton)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(650)
    })

    expect(screen.getByTestId('pedal-NYC_MUFF')).toBeTruthy()
    expect(screen.getByTestId('pedal-MS_800')).toBeTruthy()
    expect(screen.getByText('SIAMESE DR')).toBeTruthy()
  })
})
