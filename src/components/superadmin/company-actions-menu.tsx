import { CirclePause, EllipsisVertical, Power, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { Company } from "@/lib/auth-client"
import { cn } from "@/lib/utils"

export type CompanyAction = "status" | "suspend" | "delete"

type Props = {
  company: Company
  isPlatformOwner: boolean
  disabled?: boolean
  label: string
  className?: string
  onAction: (action: CompanyAction) => void
}

export function CompanyActionsMenu({ company, isPlatformOwner, disabled, label, className, onAction }: Props) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="icon-sm" aria-label={label} title={label}
          disabled={disabled} data-company-actions-menu data-company-row-action
          className={cn("size-11 rounded-[10px] border-[#e1e9e2] bg-white text-[#485f4f] shadow-none hover:bg-[#f1f8f2] md:size-9", className)}>
          <EllipsisVertical className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48" onClick={event => event.stopPropagation()}>
        {isPlatformOwner && <DropdownMenuItem onSelect={() => onAction("suspend")}>
          <CirclePause className="size-4" aria-hidden="true" /> Suspender licença
        </DropdownMenuItem>}
        <DropdownMenuItem onSelect={() => onAction("status")}>
          <Power className="size-4" aria-hidden="true" />
          {company.status === "active" ? "Desativar empresa" : "Ativar empresa"}
        </DropdownMenuItem>
        {isPlatformOwner && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red-600 focus:bg-red-50 focus:text-red-700" onSelect={() => onAction("delete")}>
            <Trash2 className="size-4" aria-hidden="true" /> Excluir empresa
          </DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
