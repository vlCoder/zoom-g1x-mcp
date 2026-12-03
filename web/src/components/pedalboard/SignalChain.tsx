import { Fragment } from 'react'
import { Plus } from 'lucide-react'
import { MAX_CHAIN_SLOTS, hasAvailableSlot } from '../../domain/rules/chainRules'
import { usePedalboardStore } from '../../store/usePedalboardStore'
import { PatchCable } from './PatchCable'
import { PedalChassis } from './PedalChassis'

export function SignalChain() {
  const currentPatch = usePedalboardStore((s) => s.currentPatch)
  const effects = currentPatch?.effects ?? []
  const canAppendSlot = hasAvailableSlot(effects)

  return (
    <section
      aria-label="Cadeia de sinal de pedais"
      className="flex-1 min-w-0 h-full overflow-x-auto overflow-y-hidden bg-[#14151A] relative flex flex-col justify-center px-3 xl:px-5 py-4"
      style={{
        backgroundImage:
          'radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)',
        backgroundSize: '12px 12px',
      }}
    >
      {/* Cabeçalho discreto da cadeia */}
      <div className="absolute top-3 left-4 right-4 flex items-center justify-between font-telemetry text-[10px] text-[#71717A] pointer-events-none select-none">
        <span>SIGNAL CHAIN (GUITAR IN → BORNE STRIKE 30)</span>
        <span>
          SLOTS: {effects.length}/{MAX_CHAIN_SLOTS}
        </span>
      </div>

      {/* Pedais conectados da esquerda para a direita (sem corte em FX1) */}
      <div className="flex items-center justify-start min-w-max mx-auto px-1">
        {/* Jack IN */}
        <div className="pixel-bevel-inset bg-[#1C1D24] px-1.5 py-2.5 mr-1.5 font-pixel text-[8px] text-[#86EFAC] select-none shrink-0">
          IN
        </div>

        {effects.map((effect, idx) => (
          <Fragment key={`${effect.slotIndex}-${effect.effectId}`}>
            {idx > 0 && <PatchCable />}
            <PedalChassis effect={effect} />
          </Fragment>
        ))}

        {/* Regra dos 5 slots: exibe slot vazio tracejado APENAS se houver espaço (< 5) */}
        {canAppendSlot && (
          <>
            {effects.length > 0 && <PatchCable />}
            <button
              type="button"
              className="w-[152px] 2xl:w-[172px] h-[356px] shrink-0 border-2 border-dashed border-[#3F3F46] hover:border-[#6DFF7A] bg-[#181920]/70 text-[#71717A] hover:text-[#6DFF7A] flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Plus className="w-6 h-6" />
              <span className="font-pixel text-[9px]">+ ADD FX</span>
            </button>
          </>
        )}

        {/* Jack OUT */}
        <div className="pixel-bevel-inset bg-[#1C1D24] px-1.5 py-2.5 ml-1.5 font-pixel text-[8px] text-[#FBBF24] select-none shrink-0">
          OUT
        </div>
      </div>
    </section>
  )
}
