import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react'
import type { EffectParameter } from '../../domain/entities/patch'

const FULL_RANGE_DRAG_PX = 150
const FINE_TUNE_MULTIPLIER = 4
const MIN_ANGLE = -135
const MAX_ANGLE = 135

export interface RotaryKnobProps {
  param: EffectParameter
  knobColor: string
  labelColor: string
  compact?: boolean
  isAiHighlighted?: boolean
  onChange: (nextValue: number) => void
}

export function RotaryKnob({
  param,
  knobColor,
  labelColor,
  compact = false,
  isAiHighlighted = false,
  onChange,
}: RotaryKnobProps) {
  const [isDragging, setIsDragging] = useState(false)
  const dragStartY = useRef(0)
  const dragStartValue = useRef(param.value)

  const span = Math.max(1, param.max - param.min)
  const ratio = (param.value - param.min) / span
  const angle = MIN_ANGLE + ratio * (MAX_ANGLE - MIN_ANGLE)

  const clampValue = (raw: number) =>
    Math.min(param.max, Math.max(param.min, Math.round(raw)))

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStartY.current = e.clientY
    dragStartValue.current = param.value
    setIsDragging(true)
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDragging) {
      return
    }
    const deltaY = dragStartY.current - e.clientY
    const effectiveRangePx = e.shiftKey
      ? FULL_RANGE_DRAG_PX * FINE_TUNE_MULTIPLIER
      : FULL_RANGE_DRAG_PX
    const nextValue = clampValue(
      dragStartValue.current + (deltaY / effectiveRangePx) * span,
    )
    if (nextValue !== param.value) {
      onChange(nextValue)
    }
  }

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setIsDragging(false)
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    }
  }

  const handleDoubleClick = () => {
    onChange(param.defaultValue)
  }

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault()
    const step = e.deltaY < 0 ? 1 : -1
    const nextValue = clampValue(param.value + step)
    if (nextValue !== param.value) {
      onChange(nextValue)
    }
  }

  const dialSize = compact ? 'w-9 h-9' : 'w-11 h-11'
  const ringStyle = isDragging
    ? 'ring-2 ring-[#22D3EE] shadow-[0_0_10px_rgba(34,211,238,0.85)]'
    : isAiHighlighted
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

      <div
        role="slider"
        tabIndex={0}
        aria-label={param.name}
        aria-valuemin={param.min}
        aria-valuemax={param.max}
        aria-valuenow={param.value}
        title={`${param.name}: ${param.value} (Arraste verticalmente • Shift: fino • Duplo clique: reset)`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        className={`${dialSize} rounded-full relative cursor-ns-resize flex items-center justify-center border-2 border-[#090A0D] transition-shadow ${ringStyle}`}
        style={{
          backgroundColor: knobColor,
          boxShadow: isDragging
            ? '0 0 10px rgba(34,211,238,0.85), inset 2px 2px 0 rgba(255,255,255,0.22)'
            : isAiHighlighted
              ? '0 0 12px rgba(74,222,128,0.9), inset 2px 2px 0 rgba(255,255,255,0.22)'
              : 'inset 2px 2px 0 rgba(255,255,255,0.22), inset -2px -2px 0 rgba(0,0,0,0.65), 2px 2px 0 #090A0D',
        }}
      >
        {/* Indicador de ângulo 16-bit (-135° a +135°) */}
        <div
          className="w-full h-full rounded-full relative pointer-events-none"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <span
            className={`absolute top-1 left-1/2 -translate-x-1/2 w-1 ${
              compact ? 'h-3' : 'h-3.5'
            } ${isAiHighlighted ? 'bg-[#4ADE80]' : isDragging ? 'bg-[#22D3EE]' : 'bg-[#F8FAFC]'}`}
          />
        </div>
      </div>

      <span
        className={`font-telemetry text-[10px] font-semibold px-1 leading-tight bg-black/50 border border-black/60 ${
          isAiHighlighted
            ? 'text-[#4ADE80]'
            : isDragging
              ? 'text-[#22D3EE]'
              : 'text-[#E4E4E7]'
        }`}
      >
        {param.value}
        {param.unit ?? ''}
      </span>
    </div>
  )
}
