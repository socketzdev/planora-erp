import * as React from "react"
import { Progress as ProgressPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

function Progress({ className, value = 0, ...props }: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  const percent = Math.min(100, Math.max(0, value ?? 0))
  return <ProgressPrimitive.Root data-slot="progress" value={percent} className={cn("relative h-2 w-full overflow-hidden rounded-full bg-[#eef3ef]", className)} {...props}>
    <ProgressPrimitive.Indicator data-slot="progress-indicator" className="block size-full rounded-full bg-[#098459] transition-transform duration-300 ease-out" style={{ transform: 'translateX(-' + (100 - percent) + '%)' }} />
  </ProgressPrimitive.Root>
}
export { Progress }
