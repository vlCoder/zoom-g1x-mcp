import type { EffectParameter } from '../../domain/entities/patch'

export interface ToggleSwitchProps {
  param: EffectParameter
  labelColor: string
  compact?: boolean
  isAiHighlighted?: boolean
  onChange: (nextValue: number) => void
}

export function ToggleSwitch({
  param,
  labelColor,
  compact = false,
  isAiHighlighted = false,
  onChange,
}: ToggleSwitchProps) {
  const isOn = param.value === param.max

  const handleToggle = () => {
    onChange(isOn ? param.min : param.max)
  }

  const housingHeight = compact ? 'h-9 w-7' : 'h-11 w-8'
  const highlightRing = isAiHighlighted
    ? 'ring-2 ring-[#4ADE80] shadow-[0_0_12px_rgba(74,222,128,0.9)]'
    : 'ring-1 ring-black/70'

  return (
    <div className="flex flex-col items-center gap-0.5 select-none">
      <span
        className="font-telemetry text-[9px] font-bold uppercase tracking-tight leading-none truncate max-w-full"
        style={{ color: labelColor }}
      >
        {param.name}
      </span>

      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-label={param.name}
        title={`${param.name}: ${isOn ? 'ON' : 'OFF'} (Clique para alternar)`}
        onClick={handleToggle}
        className={`${housingHeight} relative bg-[#27272A] border-2 border-[#090A0D] cursor-pointer flex flex-col items-center justify-between p-1 transition-shadow ${highlightRing}`}
        style={{
          boxShadow: isAiHighlighted
            ? '0 0 12px rgba(74,222,128,0.9), inset 2px 2px 0 rgba(0,0,0,0.65)'
            : 'inset 2px 2px 0 rgba(0,0,0,0.7), inset -1px -1px 0 rgba(255,255,255,0.2)',
        }}
      >
        {/* LED superior indicando estado ON */}
        <span
          aria-hidden="true"
          className={`w-1.5 h-1.5 rounded-full border border-black ${
            isOn
              ? 'bg-[#4ADE80] shadow-[0_0_6px_#4ADE80]'
              : 'bg-[#3F3F46]'
          }`}
        />

        {/* Alavanca metálica vertical 16-bit (para cima = ON, para baixo = OFF) */}
        <span
          aria-hidden="true"
          className={`w-3.5 h-3.5 bg-[#D4D4D8] border-2 border-[#090A0D] shadow-[inset_1px_1px_0_#FFFFFF,inset_-1px_-1px_0_#71717A] transition-transform ${
            isOn ? '-translate-y-0.5' : 'translate-y-0.5 bg-[#A1A1AA]'
          }`}
        />
      </button>

      <span
        className={`font-telemetry text-[10px] font-semibold px-1 leading-tight bg-black/50 border border-black/60 ${
          isAiHighlighted
            ? 'text-[#4ADE80]'
            : isOn
              ? 'text-[#86EFAC]'
              : 'text-[#A1A1AA]'
        }`}
      >
        {isOn ? 'ON' : 'OFF'}
      </span>
    </div>
  )
}
