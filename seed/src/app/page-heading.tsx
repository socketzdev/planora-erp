import type { ReactNode } from "react"
import { Badge } from "@/components/ui/badge"

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
      <div>
        <div className="mb-3 flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-[#72ad75]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{eyebrow}</span>
          <Badge variant="outline" className="ml-1 rounded-full text-[10px] font-medium text-muted-foreground">Demonstração</Badge>
        </div>
        <h1 className="text-[30px] font-semibold tracking-[-0.055em] text-[#1c201d] sm:text-[36px]">{title}</h1>
        <p className="mt-2 text-[13px] text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  )
}
