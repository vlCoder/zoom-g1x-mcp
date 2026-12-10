import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  HardDrive,
  HelpCircle,
  MonitorSmartphone,
  Upload,
  UploadCloud,
  Usb,
} from 'lucide-react'
import {
  resolveConnectionHealth,
  type ConnectionHealthLevel,
} from '../../domain/rules/connectionHealth'
import { calculateDspLoad } from '../../domain/rules/dspCalculator'
import { usePedalboardStore } from '../../store/usePedalboardStore'
import { StudioHelpModal } from '../onboarding/StudioHelpModal'

const DSP_SEGMENTS = 10

const HEALTH_STYLES: Record<ConnectionHealthLevel, { badge: string; led: string }> = {
  SIMULATOR: {
    badge: 'bg-[#1E293B] text-[#93C5FD]',
    led: 'bg-[#60A5FA] shadow-[0_0_6px_#60A5FA]',
  },
  SERVER_OFFLINE: {
    badge: 'bg-[#2A0F12] text-[#FCA5A5]',
    led: 'bg-[#EF4444] shadow-[0_0_6px_#EF4444]',
  },
  PEDAL_UNPLUGGED: {
    badge: 'bg-[#2A1C05] text-[#FCD34D]',
    led: 'bg-[#F59E0B] shadow-[0_0_6px_#F59E0B]',
  },
  LIVE_OK: {
    badge: 'bg-[#0F1F14] text-[#86EFAC]',
    led: 'bg-[#4ADE80] shadow-[0_0_6px_#4ADE80]',
  },
}

function CornerScrew() {
  return (
    <span
      aria-hidden="true"
      className="w-2.5 h-2.5 rounded-full bg-[#71717A] border border-[#18181B] shadow-[inset_1px_1px_0_#D4D4D8] inline-flex items-center justify-center"
    >
      <span className="w-1.5 h-[1px] bg-[#27272A] rotate-45 block" />
    </span>
  )
}

export function StudioHeader() {
  const currentPatch = usePedalboardStore((s) => s.currentPatch)
  const presets = usePedalboardStore((s) => s.presets)
  const midiConnected = usePedalboardStore((s) => s.midiConnected)
  const wsConnected = usePedalboardStore((s) => s.wsConnected)
  const isMockMode = usePedalboardStore((s) => s.isMockMode)
  const pendingSyncSlots = usePedalboardStore((s) => s.pendingSyncSlots)
  const isPushingPending = usePedalboardStore((s) => s.isPushingPending)

  const selectSlot = usePedalboardStore((s) => s.selectSlot)
  const updatePatchName = usePedalboardStore((s) => s.updatePatchName)
  const saveCurrentPatchToFlash = usePedalboardStore((s) => s.saveCurrentPatchToFlash)
  const pushPendingPatchesToPedal = usePedalboardStore(
    (s) => s.pushPendingPatchesToPedal,
  )
  const exportCurrentPatchZptc = usePedalboardStore(
    (s) => s.exportCurrentPatchZptc,
  )
  const importPatchFromZptc = usePedalboardStore((s) => s.importPatchFromZptc)
  const toggleGatewayMode = usePedalboardStore((s) => s.toggleGatewayMode)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [isEditingName, setIsEditingName] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [isHelpOpen, setIsHelpOpen] = useState(false)

  const pendingSet = new Set(pendingSyncSlots)
  const canPushToPedal =
    !isMockMode && midiConnected && pendingSyncSlots.length > 0
  const health = resolveConnectionHealth({ isMockMode, wsConnected, midiConnected })
  const healthStyle = HEALTH_STYLES[health.level]

  useEffect(() => {
    if (currentPatch && !isEditingName) {
      setDraftName(currentPatch.name.trimEnd())
    }
  }, [currentPatch, isEditingName])

  const dspReport = calculateDspLoad(currentPatch?.effects ?? [])
  const filledSegments = Math.min(
    DSP_SEGMENTS,
    Math.ceil((dspReport.totalPercentage / 100) * DSP_SEGMENTS),
  )

  const segmentColorClass =
    dspReport.status === 'OVERLOAD'
      ? 'bg-[#EF4444]'
      : dspReport.status === 'WARNING'
        ? 'bg-[#F59E0B]'
        : 'bg-[#4ADE80]'

  const commitNameEdit = () => {
    if (isEditingName) {
      updatePatchName(draftName)
      setIsEditingName(false)
    }
  }

  const handleSave = async () => {
    if (!currentPatch || isSaving) {
      return
    }
    setIsSaving(true)
    try {
      await saveCurrentPatchToFlash()
    } finally {
      setIsSaving(false)
    }
  }

  const handleImportFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      void importPatchFromZptc(file)
    }
    event.target.value = ''
  }

  return (
    <header className="wood-panel relative px-4 py-2.5 shrink-0 select-none">
      {/* Parafusos pixelados nos 4 cantos */}
      <div className="absolute top-1.5 left-1.5"><CornerScrew /></div>
      <div className="absolute top-1.5 right-1.5"><CornerScrew /></div>
      <div className="absolute bottom-1.5 left-1.5"><CornerScrew /></div>
      <div className="absolute bottom-1.5 right-1.5"><CornerScrew /></div>

      <div className="pixel-bevel bg-[#1C1D24] px-3 py-2 flex items-center justify-between gap-3">
        {/* Esquerda: Logo + Badge de saúde real + Seletor de modo OFFLINE SIM / USB LIVE */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex flex-col gap-1">
            <h1 className="font-pixel text-[11px] sm:text-xs text-[#F8FAFC] tracking-wider leading-tight">
              zoom-g1x-mcp
            </h1>
            <span
              data-testid="connection-health-badge"
              data-level={health.level}
              className={`pixel-bevel-inset inline-flex items-center gap-1.5 px-1.5 py-0.5 font-telemetry text-[10px] whitespace-nowrap ${healthStyle.badge}`}
            >
              <span className={`w-2 h-2 rounded-full border border-black ${healthStyle.led}`} />
              {health.label}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Modo de operação"
            className="pixel-bevel-inset flex bg-[#111217] p-0.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={isMockMode}
              onClick={() => !isMockMode && void toggleGatewayMode()}
              title="Simulador offline no navegador (sem pedaleira)"
              className={`px-2 py-1 font-pixel text-[8px] whitespace-nowrap cursor-pointer flex items-center gap-1 ${
                isMockMode
                  ? 'pixel-bevel bg-[#334155] text-[#E2E8F0]'
                  : 'text-[#71717A] hover:text-[#CBD5E1]'
              }`}
            >
              <MonitorSmartphone className="w-3 h-3" />
              OFFLINE SIM
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!isMockMode}
              onClick={() => isMockMode && void toggleGatewayMode()}
              title="Hardware real via backend FastAPI (porta 8000) + USB-MIDI"
              className={`px-2 py-1 font-pixel text-[8px] whitespace-nowrap cursor-pointer flex items-center gap-1 ${
                !isMockMode
                  ? 'pixel-bevel bg-[#3F3F46] text-[#F4F4F5]'
                  : 'text-[#71717A] hover:text-[#CBD5E1]'
              }`}
            >
              <Usb className="w-3 h-3" />
              USB LIVE
            </button>
          </div>
        </div>

        {/* Centro-Esquerda: Preset Quick-Selector */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Slot anterior"
            onClick={() =>
              currentPatch && void selectSlot(currentPatch.slotNumber - 1)
            }
            className="pixel-bevel bg-[#27272A] hover:bg-[#3F3F46] active:translate-y-[1px] p-1.5 text-[#E4E4E7] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <select
            aria-label="Preset Quick-Selector"
            value={currentPatch?.slotNumber ?? 17}
            onChange={(e) => void selectSlot(Number(e.target.value))}
            className="pixel-bevel-inset bg-[#111217] text-[#E4E4E7] font-telemetry text-xs px-2.5 py-1.5 min-w-[168px] outline-none focus:border-[#4ADE80]"
          >
            {presets.map((preset) => {
              const isPending = pendingSet.has(preset.slotNumber)
              return (
                <option key={preset.slotNumber} value={preset.slotNumber}>
                  {preset.slotNumber} — {preset.name.trim() || 'EMPTY'}
                  {isPending ? ' [PENDING SYNC]' : ''}
                </option>
              )
            })}
          </select>

          <button
            type="button"
            aria-label="Próximo slot"
            onClick={() =>
              currentPatch && void selectSlot(currentPatch.slotNumber + 1)
            }
            className="pixel-bevel bg-[#27272A] hover:bg-[#3F3F46] active:translate-y-[1px] p-1.5 text-[#E4E4E7] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {pendingSyncSlots.length > 0 && (
            <span
              data-testid="pending-sync-badge"
              title={`Slots pendentes de sincronização: ${pendingSyncSlots.join(', ')}`}
              className="pixel-bevel-inset bg-[#451A03] text-[#FBBF24] font-pixel text-[8px] px-1.5 py-1 whitespace-nowrap"
            >
              PENDING SYNC ({pendingSyncSlots.length})
            </span>
          )}
        </div>

        {/* Centro (Destaque): Visor LCD Verde Fosforescente */}
        <div className="lcd-screen pixel-bevel-inset px-4 py-1.5 min-w-[280px] lg:min-w-[330px] flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <span className="font-pixel text-[10px] text-[#86EFAC]">
              SLOT {currentPatch?.slotNumber ?? '--'}
            </span>

            {isEditingName ? (
              <input
                type="text"
                maxLength={10}
                autoFocus
                aria-label="Nome do patch"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value.toUpperCase())}
                onBlur={commitNameEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitNameEdit()
                  } else if (e.key === 'Escape') {
                    setIsEditingName(false)
                    setDraftName(currentPatch?.name.trimEnd() ?? '')
                  }
                }}
                className="bg-[#0B160D] border border-[#6DFF7A] text-[#6DFF7A] font-pixel text-xs px-1.5 py-0.5 w-[140px] uppercase outline-none"
              />
            ) : (
              <button
                type="button"
                title="Clique para renomear o patch (máx. 10 caracteres)"
                onClick={() => {
                  setDraftName(currentPatch?.name.trimEnd() ?? '')
                  setIsEditingName(true)
                }}
                className="font-pixel text-xs text-[#6DFF7A] hover:underline cursor-pointer tracking-widest text-right"
              >
                {currentPatch ? currentPatch.name : 'LOADING...'}
              </button>
            )}
          </div>

          {/* Barra segmentada de DSP (10 blocos) */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="font-telemetry text-[10px] flex items-center gap-1 text-[#86EFAC]">
              <Cpu className="w-3 h-3" />
              DSP: {dspReport.totalPercentage}%
            </span>
            <div
              className="flex items-center gap-0.5"
              aria-label={`DSP ${dspReport.totalPercentage}% (${dspReport.status})`}
            >
              {Array.from({ length: DSP_SEGMENTS }).map((_, idx) => {
                const active = idx < filledSegments
                return (
                  <span
                    key={idx}
                    className={`w-3 h-2 border border-[#0A120B] ${
                      active ? segmentColorClass : 'bg-[#0C170E]'
                    }`}
                  />
                )
              })}
            </div>
          </div>
        </div>

        {/* Direita: IMPORT/EXPORT .ZPTC + PUSH TO PEDAL + SAVE TO FLASH + [ ? ] */}
        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".zptc"
            hidden
            aria-label="Selecionar arquivo .zptc"
            onChange={handleImportFileChange}
          />

          <button
            type="button"
            title="Importar arquivo .zptc para o slot atual (OFFLINE / PENDING SYNC)"
            onClick={() => fileInputRef.current?.click()}
            className="pixel-bevel bg-[#27272A] hover:bg-[#3F3F46] active:translate-y-[1px] px-2 py-2 font-pixel text-[8px] text-[#E4E4E7] cursor-pointer flex items-center gap-1 whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            IMPORT .ZPTC
          </button>

          <button
            type="button"
            disabled={!currentPatch}
            title="Exportar patch atual como arquivo binário .zptc"
            onClick={exportCurrentPatchZptc}
            className="pixel-bevel bg-[#27272A] hover:bg-[#3F3F46] active:translate-y-[1px] disabled:opacity-50 px-2 py-2 font-pixel text-[8px] text-[#E4E4E7] cursor-pointer flex items-center gap-1 whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            EXPORT .ZPTC
          </button>

          {canPushToPedal && (
            <button
              type="button"
              disabled={isPushingPending}
              onClick={() => void pushPendingPatchesToPedal()}
              className="pixel-bevel px-3 py-2 bg-[#16A34A] hover:bg-[#22C55E] active:translate-y-[1px] disabled:opacity-50 font-pixel text-[9px] text-[#052E16] animate-pulse cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {isPushingPending
                ? 'PUSHING...'
                : `PUSH TO PEDAL (${pendingSyncSlots.length})`}
            </button>
          )}

          <button
            type="button"
            disabled={!currentPatch || isSaving}
            onClick={() => void handleSave()}
            className={`pixel-bevel px-3 py-2 font-pixel text-[9px] flex items-center gap-1.5 cursor-pointer active:translate-y-[1px] disabled:opacity-50 whitespace-nowrap ${
              currentPatch?.isDirty
                ? 'bg-[#D97706] text-[#111217] animate-pulse hover:bg-[#F59E0B]'
                : 'bg-[#27272A] text-[#E4E4E7] hover:bg-[#3F3F46]'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            {isSaving ? 'SAVING...' : 'SAVE TO FLASH'}
          </button>

          <button
            type="button"
            aria-label="Abrir guia interativo"
            title="Ajuda / Tour 16-Bit Studio"
            onClick={() => setIsHelpOpen(true)}
            className="pixel-bevel bg-[#27272A] hover:bg-[#3F3F46] active:translate-y-[1px] px-2 py-1.5 font-pixel text-[10px] text-[#6DFF7A] cursor-pointer flex items-center gap-1"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>?</span>
          </button>
        </div>
      </div>

      <StudioHelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
    </header>
  )
}
