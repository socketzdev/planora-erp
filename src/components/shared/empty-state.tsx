import type { ReactNode } from "react"
import { Inbox } from "lucide-react"

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-14 text-center">
      <div className="mb-1 flex size-11 items-center justify-center rounded-2xl border border-[#edf0ec] bg-[#fafbfa]">
        <Inbox className="size-5 text-[#a2aea1]" />
      </div>
      <h3 className="text-sm font-semibold text-[#323b32]">{title}</h3>
      <p className="max-w-xs text-[12px] leading-5 text-[#919991]">{description}</p>
      {action}
    </div>
  )
}
