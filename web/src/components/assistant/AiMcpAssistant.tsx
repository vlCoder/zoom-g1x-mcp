import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { Send, Sparkles } from 'lucide-react'
import { usePedalboardStore } from '../../store/usePedalboardStore'

const PROMPT_PLACEHOLDER =
  'Ex: Use a skill Guitar Tone Engine e crie um timbre igual ao Smashing Pumpkins no álbum Siamese Dream.'

export function AiMcpAssistant() {
  const aiLogs = usePedalboardStore((s) => s.aiLogs)
  const activeSkill = usePedalboardStore((s) => s.activeSkill)
  const isAiProcessing = usePedalboardStore((s) => s.isAiProcessing)
  const submitAiPrompt = usePedalboardStore((s) => s.submitAiPrompt)

  const [prompt, setPrompt] = useState('')
  const feedEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [aiLogs.length])

  const sendCurrentPrompt = async () => {
    const trimmed = prompt.trim()
    if (!trimmed || isAiProcessing) {
      return
    }
    setPrompt('')
    await submitAiPrompt(trimmed)
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    void sendCurrentPrompt()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void sendCurrentPrompt()
    }
  }

  return (
    <aside
      aria-label="AI MCP Assistant"
      className="pixel-bevel w-80 xl:w-96 shrink-0 h-full bg-[#181920] flex flex-col overflow-hidden"
    >
      {/* Topo do painel lateral */}
      <div className="px-3.5 py-2.5 bg-[#1C1D24] border-b-2 border-[#090A0D] flex items-center justify-between select-none">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#4ADE80]" />
          <h2 className="font-pixel text-[10px] text-[#F4F4F5] tracking-wider">
            AI MCP ASSISTANT
          </h2>
        </div>
        <span
          aria-label={isAiProcessing ? 'Processando IA' : 'IA pronta'}
          className={`w-2.5 h-2.5 rounded-full border border-black ${
            isAiProcessing
              ? 'bg-[#F59E0B] shadow-[0_0_8px_#F59E0B] animate-pulse'
              : 'bg-[#4ADE80] shadow-[0_0_8px_#4ADE80]'
          }`}
        />
      </div>

      {/* Feed de Logs estilo terminal retrô */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 bg-[#0E1014] pixel-bevel-inset m-2.5 space-y-2 font-telemetry text-xs">
        {aiLogs.length === 0 ? (
          <div className="text-[#71717A] leading-relaxed">
            <p className="text-[#4ADE80]">&gt; ZOOM G1X FOUR MCP READY.</p>
            <p className="mt-1">
              Descreva um timbre (ex.: Smashing Pumpkins, Pearl Jam, Yellowcard,
              Deftones) para ajustar a pedaleira ao vivo.
            </p>
          </div>
        ) : (
          aiLogs.map((entry) => {
            const badgeClass =
              entry.source === 'USER'
                ? 'text-[#38BDF8]'
                : entry.source === 'AI'
                  ? 'text-[#4ADE80]'
                  : 'text-[#FBBF24]'

            return (
              <div
                key={entry.id}
                className="leading-relaxed border-b border-white/5 pb-1.5"
              >
                <span className="text-[#52525B] mr-1.5">[{entry.timestamp}]</span>
                <span className={`font-bold mr-1.5 ${badgeClass}`}>
                  [{entry.source}]
                </span>
                <span className="text-[#E4E4E7] break-words">{entry.text}</span>
              </div>
            )
          })
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Formulário de Prompt */}
      <form
        onSubmit={handleSubmit}
        className="px-2.5 pb-2.5 flex flex-col gap-2 shrink-0"
      >
        <textarea
          rows={3}
          aria-label="Comando de timbre para o Assistente MCP"
          placeholder={PROMPT_PLACEHOLDER}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isAiProcessing}
          className="pixel-bevel-inset w-full resize-none bg-[#101218] text-[#E4E4E7] placeholder:text-[#52525B] font-telemetry text-xs p-2.5 outline-none focus:border-[#4ADE80] disabled:opacity-60"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="font-telemetry text-[10px] text-[#86EFAC] truncate min-h-[16px]">
            {activeSkill ? `[ ACTIVE SKILL: ${activeSkill} ]` : ''}
          </div>

          <button
            type="submit"
            disabled={isAiProcessing || prompt.trim().length === 0}
            className="pixel-bevel px-3.5 py-2 bg-[#16A34A] hover:bg-[#22C55E] active:translate-y-[1px] disabled:opacity-50 font-pixel text-[9px] text-[#052E16] cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-3 h-3" />
            {isAiProcessing ? 'WAIT...' : 'SEND'}
          </button>
        </div>
      </form>
    </aside>
  )
}
