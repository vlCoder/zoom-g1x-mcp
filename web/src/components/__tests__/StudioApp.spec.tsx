import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { resetPedalboardStore, usePedalboardStore } from '../../store/usePedalboardStore'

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

  it('renders ToggleSwitch for binary parameters like BOOST on TS_DRIVE and toggles ON/OFF with single click', async () => {
    render(<App />)

    await act(async () => {
      await Promise.resolve()
    })

    const boostSwitch = screen.getByRole('switch', { name: 'BOOST' })
    expect(boostSwitch.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(boostSwitch)
    expect(boostSwitch.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('pending-sync-badge')).toBeTruthy()

    // Simulate LIVE mode + MIDI connected to reveal PUSH TO PEDAL button
    act(() => {
      usePedalboardStore.setState({ isMockMode: false, midiConnected: true })
    })
    expect(screen.getByRole('button', { name: /PUSH TO PEDAL/i })).toBeTruthy()
  })

  it('opens StudioHelpModal via [ ? ] button and navigates through steps 1/4 to 4/4', async () => {
    render(<App />)

    await act(async () => {
      await Promise.resolve()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Abrir guia interativo' }))
    expect(screen.getByRole('dialog', { name: 'Guia Interativo 16-Bit Studio' })).toBeTruthy()
    expect(screen.getByText('1/4')).toBeTruthy()
    expect(screen.getByText('Visor LCD & Medidor DSP')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /NEXT/i }))
    expect(screen.getByText('2/4')).toBeTruthy()
    expect(screen.getByText('Cadeia de 5 Slots & Controles')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /NEXT/i }))
    expect(screen.getByText('3/4')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /NEXT/i }))
    expect(screen.getByText('4/4')).toBeTruthy()
    expect(screen.getByText('AI MCP Assistant')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /FINISH/i }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
