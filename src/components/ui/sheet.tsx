import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"

const Sheet = DialogPrimitive.Root
const SheetClose = DialogPrimitive.Close
function SheetContent({ className, children, ...props }: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[#101b14]/40 backdrop-blur-[2px]" />
    <DialogPrimitive.Content data-slot="sheet-content" className={cn("fixed inset-y-0 left-0 z-50 flex h-dvh w-[280px] max-w-[85vw] flex-col overflow-hidden border-r bg-white shadow-2xl outline-none", className)} {...props}>
      {children}
      <DialogPrimitive.Close className="absolute right-4 top-5 z-10 rounded-md p-1.5 text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-emerald-300" aria-label="Fechar menu">
        <X className="size-4" />
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
}
const SheetTitle = DialogPrimitive.Title
const SheetDescription = DialogPrimitive.Description
export { Sheet, SheetClose, SheetContent, SheetTitle, SheetDescription }
