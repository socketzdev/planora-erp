import type { LucideIcon } from "lucide-react"

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string
  value: string
  hint: string
  icon: LucideIcon
}) {
  return (
    <div className="planora-surface rounded-[20px] p-5 sm:p-6">
      <div className="mb-6 flex items-center justify-between text-[#929a93]">
        <span className="text-[12px] font-medium">{label}</span>
        <span className="flex size-8 items-center justify-center rounded-[10px] bg-[#f5f7f5] text-[#667d68]">
          <Icon className="size-4" strokeWidth={1.7} />
        </span>
      </div>
      <div className="text-[27px] font-semibold leading-none tracking-[-0.055em] text-[#242b24] sm:text-[30px]">
        {value}
      </div>
      <p className="mt-3 text-[11px] leading-5 text-[#9ba29b]">{hint}</p>
    </div>
  )
}
