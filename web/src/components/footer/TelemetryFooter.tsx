import { usePedalboardStore } from '../../store/usePedalboardStore'

export function TelemetryFooter() {
  const midiConnected = usePedalboardStore((s) => s.midiConnected)
  const lastTelemetryMsg = usePedalboardStore((s) => s.lastTelemetryMsg)

  return (
    <footer className="h-7 px-4 bg-[#0D0E12] border-t-2 border-[#27272A] flex items-center justify-between gap-4 font-telemetry text-[11px] text-[#A1A1AA] shrink-0 select-none">
      <div className="flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full ${
            midiConnected ? 'bg-[#4ADE80]' : 'bg-[#EF4444]'
          }`}
        />
        <span className={midiConnected ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>
          STATUS: {midiConnected ? 'MIDI USB OK' : 'MIDI DISCONNECTED'}
        </span>
      </div>

      <div className="hidden md:block text-[#71717A]">
        Shift+Drag: Fine Tune | Dbl-Click: Reset | Wheel: ±1
      </div>

      <div className="text-[#D4D4D8] truncate max-w-[340px]" title={lastTelemetryMsg}>
        Last MSG: <span className="text-[#6DFF7A]">{lastTelemetryMsg}</span>
      </div>
    </footer>
  )
}
