import type { EffectSlot } from '../../domain/entities/patch'
import { isBinaryParameter } from '../../domain/rules/parameterRules'
import { resolvePedalSkin } from '../../domain/skins/pedalSkins'
import { usePedalboardStore } from '../../store/usePedalboardStore'
import { RotaryKnob } from './RotaryKnob'
import { ToggleSwitch } from './ToggleSwitch'

export interface PedalChassisProps {
  effect: EffectSlot
}

export function PedalChassis({ effect }: PedalChassisProps) {
  const changeKnobValue = usePedalboardStore((s) => s.changeKnobValue)
  const togglePedalBypass = usePedalboardStore((s) => s.togglePedalBypass)
  const recentlyAiUpdatedParams = usePedalboardStore(
    (s) => s.recentlyAiUpdatedParams,
  )

  const skin = resolvePedalSkin(effect.effectId, effect.category)
  const paramCount = effect.parameters.length
  const isCompact = paramCount >= 5
  const knobGridClass =
    paramCount === 3 || paramCount >= 5 ? 'grid-cols-3' : 'grid-cols-2'

  return (
    <article
      data-testid={`pedal-${effect.effectId}`}
      aria-label={`${effect.name} (${effect.effectId})`}
      className={`pixel-bevel relative w-[164px] 2xl:w-[184px] h-[356px] shrink-0 flex flex-col justify-between transition-all select-none ${
        effect.bypassed ? 'opacity-75 brightness-85' : ''
      }`}
      style={{
        backgroundColor: skin.bodyBg,
        boxShadow: `inset 2px 2px 0 0 ${skin.bodyBorderLight}, inset -2px -2px 0 0 ${skin.bodyBorderDark}, 4px 4px 0 0 #090A0D`,
      }}
    >
      {/* Topo: Categoria + Slot + DSP */}
      <div className="px-2.5 pt-2 pb-1 flex items-center justify-between border-b border-black/30">
        <span
          className="font-telemetry text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-black/45"
          style={{ color: skin.labelColor }}
        >
          {effect.category.replace('_', '/')}
        </span>
        <span className="font-telemetry text-[9px] text-white/80 bg-black/45 px-1 py-0.5">
          FX{effect.slotIndex + 1} • {effect.dspCost}%
        </span>
      </div>

      {/* Área de Knobs */}
      <div className="flex-1 px-2 py-2 flex items-center justify-center">
        <div
          className={`grid ${knobGridClass} ${
            isCompact ? 'gap-x-1.5 gap-y-1.5' : 'gap-x-2.5 gap-y-2.5'
          } w-full place-items-center`}
        >
          {effect.parameters.map((param) => {
            const paramKey = `${effect.slotIndex}-${param.id}`
            const paramLabelColor =
              skin.accentPanelBg && effect.effectId === 'NYC_MUFF'
                ? '#18181B'
                : skin.labelColor
            const isHighlighted = Boolean(recentlyAiUpdatedParams[paramKey])

            if (isBinaryParameter(param)) {
              return (
                <ToggleSwitch
                  key={param.id}
                  param={param}
                  labelColor={paramLabelColor}
                  compact={isCompact}
                  isAiHighlighted={isHighlighted}
                  onChange={(nextValue) =>
                    changeKnobValue(effect.slotIndex, Number(param.id), nextValue)
                  }
                />
              )
            }

            return (
              <RotaryKnob
                key={param.id}
                param={param}
                knobColor={skin.knobColor}
                labelColor={paramLabelColor}
                compact={isCompact}
                isAiHighlighted={isHighlighted}
                onChange={(nextValue) =>
                  changeKnobValue(effect.slotIndex, Number(param.id), nextValue)
                }
              />
            )
          })}
        </div>
      </div>

      {/* Placa Inferior (destaque Big Muff Pi quando accentPanelBg estiver definido) */}
      <div
        className="px-2.5 pt-2 pb-2.5 border-t-2 border-black/60 flex flex-col items-center gap-2"
        style={{
          backgroundColor: skin.accentPanelBg ?? 'rgba(0, 0, 0, 0.25)',
        }}
      >
        {/* LED + Serigrafia */}
        <div className="w-full flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <h2
              className="font-pixel text-[10px] uppercase leading-tight truncate"
              style={{ color: skin.labelColor }}
            >
              {effect.name}
            </h2>
            <span className="font-telemetry text-[9px] text-white/60 uppercase">
              {effect.effectId}
            </span>
          </div>

          <span
            aria-label={effect.bypassed ? 'LED apagado (bypass)' : 'LED aceso (ativo)'}
            className="w-3.5 h-3.5 rounded-full border-2 border-[#090A0D] shrink-0 transition-all"
            style={{
              backgroundColor: effect.bypassed ? '#27272A' : skin.ledColor,
              boxShadow: effect.bypassed
                ? 'inset 1px 1px 0 rgba(255,255,255,0.1)'
                : `0 0 10px ${skin.ledColor}, 0 0 4px #FFFFFF`,
            }}
          />
        </div>

        {/* Footswitch Metálico BYPASS */}
        <button
          type="button"
          onClick={() => togglePedalBypass(effect.slotIndex)}
          className="pixel-bevel w-full py-1.5 bg-[#52525B] hover:bg-[#71717A] active:translate-y-[1px] font-pixel text-[8px] text-[#F4F4F5] tracking-widest cursor-pointer flex items-center justify-center gap-1.5"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-[#D4D4D8] border border-[#18181B] shadow-[inset_1px_1px_0_#FFFFFF]" />
          {effect.bypassed ? 'BYPASSED' : 'BYPASS'}
        </button>
      </div>
    </article>
  )
}
