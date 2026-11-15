import * as React from "react"
import { DropdownMenu as DropdownPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

const DropdownMenu = DropdownPrimitive.Root
const DropdownMenuTrigger = DropdownPrimitive.Trigger
function DropdownMenuContent({ className, sideOffset = 7, ...props }: React.ComponentProps<typeof DropdownPrimitive.Content>) {
  return <DropdownPrimitive.Portal>
    <DropdownPrimitive.Content data-slot="dropdown-menu-content" sideOffset={sideOffset} className={cn("z-50 min-w-52 rounded-xl border border-[#e7ece8] bg-white p-1.5 text-[#213128] shadow-xl outline-none", className)} {...props} />
  </DropdownPrimitive.Portal>
}
function DropdownMenuItem({ className, ...props }: React.ComponentProps<typeof DropdownPrimitive.Item>) {
  return <DropdownPrimitive.Item data-slot="dropdown-menu-item" className={cn("flex cursor-default select-none items-center gap-2 rounded-lg px-3 py-2.5 text-xs outline-none transition-colors focus:bg-[#f2f6f3] data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&>svg]:size-4", className)} {...props} />
}
function DropdownMenuLabel({ className, ...props }: React.ComponentProps<typeof DropdownPrimitive.Label>) {
  return <DropdownPrimitive.Label className={cn("px-3 py-2 text-xs font-semibold", className)} {...props} />
}
function DropdownMenuSeparator({ className, ...props }: React.ComponentProps<typeof DropdownPrimitive.Separator>) {
  return <DropdownPrimitive.Separator className={cn("my-1 h-px bg-[#eef1ef]", className)} {...props} />
}
export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator }
