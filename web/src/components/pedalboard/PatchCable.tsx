export function PatchCable() {
  return (
    <div
      aria-hidden="true"
      className="flex items-center shrink-0 select-none"
    >
      {/* Plugue P10 esquerdo */}
      <div className="w-2.5 h-6 bg-[#A1A1AA] border-2 border-[#090A0D] shadow-[inset_1px_1px_0_#F4F4F5]" />
      {/* Cabo trançado 16-bit */}
      <div className="w-4 xl:w-5 h-2 bg-[#18181B] border-y-2 border-[#090A0D] shadow-[inset_0_1px_0_#3F3F46]" />
      {/* Plugue P10 direito */}
      <div className="w-2.5 h-6 bg-[#A1A1AA] border-2 border-[#090A0D] shadow-[inset_1px_1px_0_#F4F4F5]" />
    </div>
  )
}
