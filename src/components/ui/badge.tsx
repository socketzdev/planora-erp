import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@/lib/utils"

const badgeVariants=cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 [&>svg]:size-3",
  {variants:{variant:{
    default:"bg-primary text-primary-foreground hover:bg-primary/90",
    secondary:"bg-secondary text-secondary-foreground",
    destructive:"bg-destructive/10 text-destructive",
    outline:"border-border bg-background text-foreground",
    success:"border-[#cde8d5] bg-[#eff9f2] text-[#117448]",
    muted:"border-border bg-muted text-muted-foreground",
    ghost:"hover:bg-muted hover:text-muted-foreground",
    link:"text-primary underline-offset-4 hover:underline"
  }},defaultVariants:{variant:"default"}}
)
function Badge({className,variant="default",asChild=false,...props}:React.ComponentProps<"span">&VariantProps<typeof badgeVariants>&{asChild?:boolean}){
  const Component=asChild?Slot.Root:"span"
  return <Component data-slot="badge" className={cn(badgeVariants({variant}),className)} {...props} />
}
export {Badge,badgeVariants}
