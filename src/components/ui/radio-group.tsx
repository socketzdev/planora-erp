import * as React from "react"
import { Circle } from "lucide-react"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return <RadioGroupPrimitive.Root
    data-slot="radio-group" className={cn("grid gap-2",className)} {...props}/>
}

function RadioGroupItem({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return <RadioGroupPrimitive.Item
    data-slot="radio-group-item"
    className={cn("aspect-square size-4 shrink-0 rounded-full border border-input text-primary shadow-xs outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-40 data-[state=checked]:border-primary",className)}
    {...props}>
    <RadioGroupPrimitive.Indicator className="relative flex size-full items-center justify-center">
      <Circle className="size-2 fill-current text-current"/>
    </RadioGroupPrimitive.Indicator>
  </RadioGroupPrimitive.Item>
}
export { RadioGroup, RadioGroupItem }
