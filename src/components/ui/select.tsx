import * as React from "react"
import { Select as SelectPrimitive } from "radix-ui"
import { Check, ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

const Select = SelectPrimitive.Root
const SelectValue = SelectPrimitive.Value
function SelectTrigger({ className, children, ...props }: React.ComponentProps<typeof SelectPrimitive.Trigger>) {
  return <SelectPrimitive.Trigger data-slot="select-trigger" className={cn("flex h-9 min-w-0 items-center justify-between gap-2 rounded-lg border border-[#e6ebe7] bg-white px-3 text-xs text-[#39473e] shadow-xs outline-none transition-colors hover:bg-[#fbfdfb] focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-50 [&>svg]:shrink-0", className)} {...props}>
    {children}
    <SelectPrimitive.Icon asChild><ChevronDown className="size-3.5 opacity-65" /></SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
}
function SelectContent({ className, children, position = "popper", ...props }: React.ComponentProps<typeof SelectPrimitive.Content>) {
  return <SelectPrimitive.Portal>
    <SelectPrimitive.Content position={position} sideOffset={6} data-slot="select-content" className={cn("z-50 min-w-[8rem] overflow-hidden rounded-xl border border-[#e8ece8] bg-white p-1.5 text-sm shadow-xl outline-none", className)} {...props}>
      <SelectPrimitive.Viewport className="p-0">{children}</SelectPrimitive.Viewport>
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
}
function SelectItem({ className, children, ...props }: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return <SelectPrimitive.Item data-slot="select-item" className={cn("relative flex cursor-default select-none items-center rounded-lg py-2 pr-8 pl-3 text-xs text-[#334338] outline-none focus:bg-[#eef8f2] data-[disabled]:pointer-events-none data-[disabled]:opacity-50", className)} {...props}>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    <SelectPrimitive.ItemIndicator className="absolute right-2"><Check className="size-3.5 text-emerald-700" /></SelectPrimitive.ItemIndicator>
  </SelectPrimitive.Item>
}
export { Select, SelectValue, SelectTrigger, SelectContent, SelectItem }
