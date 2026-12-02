import { useEffect } from 'react'
import { AiMcpAssistant } from './components/assistant/AiMcpAssistant'
import { TelemetryFooter } from './components/footer/TelemetryFooter'
import { StudioHeader } from './components/header/StudioHeader'
import { SignalChain } from './components/pedalboard/SignalChain'
import { usePedalboardStore } from './store/usePedalboardStore'

export default function App() {
  const initialize = usePedalboardStore((s) => s.initialize)

  useEffect(() => {
    void initialize()
  }, [initialize])

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#121316] text-[#E4E4E7]">
      <StudioHeader />
      <main className="flex-1 min-h-0 flex overflow-hidden">
        <SignalChain />
        <AiMcpAssistant />
      </main>
      <TelemetryFooter />
    </div>
  )
}
