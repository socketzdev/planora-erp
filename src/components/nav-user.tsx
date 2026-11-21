import { LogOut, UserRound } from "lucide-react"
import type { AuthUser } from "@/lib/auth-client"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"

export function NavUser({ user, onLogout, loggingOut }: {
  user: AuthUser
  onLogout: () => Promise<void>
  loggingOut: boolean
}) {
  const handle = user.email.split("@")[0] || "Admin"
  const name = handle.charAt(0).toUpperCase() + handle.slice(1)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 px-1.5 hover:bg-accent max-md:size-10 max-md:rounded-full max-md:px-1" aria-label="Abrir menu da conta">
          <Avatar className="size-8">
            <AvatarFallback className="bg-[#e6f4ec] text-[11px] font-semibold text-[#137a4f]">
              {name.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span data-planora-header-user-label="true" className="hidden max-w-24 truncate text-[12px] font-medium sm:block">{name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex items-center gap-3 py-3">
          <UserRound className="size-4 text-muted-foreground" />
          <span className="min-w-0">
            <span className="block text-[13px] font-medium">{name}</span>
            <span className="block truncate text-[11px] font-normal text-muted-foreground">{user.email}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={loggingOut} onSelect={() => void onLogout()}>
          <LogOut className="size-4" />
          {loggingOut ? "Saindo..." : "Sair da conta"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
