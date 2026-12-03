import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, HelpCircle, X } from 'lucide-react'

interface TourStep {
  title: string
  badge: string
  body: string
  tip: string
}

const TOUR_STEPS: readonly TourStep[] = [
  {
    title: 'Visor LCD & Medidor DSP',
    badge: 'STEP 1/4 • DISPLAY',
    body: 'Navegue pelos slots reais da Zoom G1X Four (10 a 59) usando o seletor ou as setas < >. Clique diretamente no nome do patch no visor LCD verde para renomear (máximo 10 caracteres ASCII) e acompanhe a barra de 10 segmentos do medidor de DSP (NORMAL < 80%, WARNING >= 80%, OVERLOAD > 100%).',
    tip: 'Dica: Pressione Enter ou clique fora do LCD para confirmar o novo nome.',
  },
  {
    title: 'Cadeia de 5 Slots & Controles',
    badge: 'STEP 2/4 • PEDALBOARD',
    body: 'Os pedais são encadeados da esquerda para a direita (IN → OUT) até o limite físico de 5 slots. Nos knobs rotativos (RotaryKnob), arraste verticalmente para ajustar, segure Shift para ajuste fino (4x), use o scroll para ±1 ou dê duplo clique para restaurar o padrão. Parâmetros binários (0/1, como BOOST e MODE) usam a chave metálica ToggleSwitch (clique simples ON/OFF).',
    tip: 'Dica: Clique no footswitch BYPASS na base do pedal para ligar/desligar o bloco.',
  },
  {
    title: 'MOCK vs LIVE & SAVE TO FLASH (0x45)',
    badge: 'STEP 3/4 • HARDWARE SYNC',
    body: 'No modo MOCK você cria e edita timbres offline — suas alterações ficam salvas localmente com a tag PENDING SYNC. Ao conectar a Zoom G1X Four via USB e alternar para LIVE, os knobs enviam comandos ao vivo para a RAM (SysEx 0x31), SAVE TO FLASH grava o slot atual na Flash (SysEx 0x45) e PUSH TO PEDAL descarrega todos os patches pendentes de uma vez.',
    tip: 'Dica: Sempre use SAVE TO FLASH ou PUSH TO PEDAL para persistir na memória da pedaleira.',
  },
  {
    title: 'AI MCP Assistant',
    badge: 'STEP 4/4 • GUITAR TONE ENGINEER',
    body: 'No painel lateral direito, descreva o timbre desejado em linguagem natural (ex.: "Smashing Pumpkins Siamese Dream", "Yellowcard Drop D" ou "Deftones Nu-Metal"). O assistente aciona a skill guitar-tone-engineer, ajusta os pedais e knobs em tempo real e destaca em verde fosforescente os parâmetros alterados pela IA.',
    tip: 'Dica: Pressione Enter para enviar o prompt (Shift+Enter quebra linha).',
  },
]

export interface StudioHelpModalProps {
  isOpen: boolean
  onClose: () => void
}

export function StudioHelpModal({ isOpen, onClose }: StudioHelpModalProps) {
  const [stepIndex, setStepIndex] = useState(0)

  useEffect(() => {
    if (!isOpen) {
      return
    }
    setStepIndex(0)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) {
    return null
  }

  const currentStep = TOUR_STEPS[stepIndex]!
  const isFirst = stepIndex === 0
  const isLast = stepIndex === TOUR_STEPS.length - 1

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guia Interativo 16-Bit Studio"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="wood-panel p-3 max-w-xl w-full">
        <div className="pixel-bevel bg-[#1C1D24] p-4 flex flex-col gap-3">
          {/* Cabeçalho do modal */}
          <div className="flex items-center justify-between border-b-2 border-[#090A0D] pb-2.5">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#6DFF7A]" />
              <h2 className="font-pixel text-[11px] text-[#F8FAFC] tracking-wider">
                HELP / STUDIO TOUR
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-pixel text-[9px] text-[#86EFAC]">
                {stepIndex + 1}/{TOUR_STEPS.length}
              </span>
              <button
                type="button"
                aria-label="Fechar guia"
                onClick={onClose}
                className="pixel-bevel bg-[#27272A] hover:bg-[#3F3F46] p-1 text-[#E4E4E7] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Tela LCD com conteúdo do passo */}
          <div className="lcd-screen pixel-bevel-inset p-4 space-y-2.5 min-h-[190px]">
            <p className="font-pixel text-[9px] text-[#86EFAC] opacity-85">
              {currentStep.badge}
            </p>
            <h3 className="font-pixel text-xs text-[#6DFF7A] leading-snug">
              {currentStep.title}
            </h3>
            <p className="font-telemetry text-xs text-[#D1FAE5] leading-relaxed">
              {currentStep.body}
            </p>
            <p className="font-telemetry text-[11px] text-[#86EFAC] border-t border-[#233E26] pt-2">
              {currentStep.tip}
            </p>
          </div>

          {/* Rodapé com indicadores e navegação */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5">
              {TOUR_STEPS.map((step, idx) => (
                <button
                  key={step.title}
                  type="button"
                  aria-label={`Ir para passo ${idx + 1}`}
                  onClick={() => setStepIndex(idx)}
                  className={`w-3 h-3 border border-[#090A0D] cursor-pointer ${
                    idx === stepIndex ? 'bg-[#6DFF7A]' : 'bg-[#27272A] hover:bg-[#3F3F46]'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="pixel-bevel bg-[#27272A] hover:bg-[#3F3F46] disabled:opacity-40 px-2.5 py-1.5 font-pixel text-[9px] text-[#E4E4E7] cursor-pointer flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                PREV
              </button>

              {isLast ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="pixel-bevel bg-[#16A34A] hover:bg-[#22C55E] px-3 py-1.5 font-pixel text-[9px] text-[#052E16] cursor-pointer"
                >
                  FINISH
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1))
                  }
                  className="pixel-bevel bg-[#16A34A] hover:bg-[#22C55E] px-3 py-1.5 font-pixel text-[9px] text-[#052E16] cursor-pointer flex items-center gap-1"
                >
                  NEXT
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
