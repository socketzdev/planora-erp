import { Bot, ExternalLink, ShieldCheck, Sparkles } from "lucide-react"

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"

export function AssistantPanel({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (value: boolean) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-[430px]">
        <SheetHeader className="border-b px-6 py-6 text-left">
          <div className="mb-4 flex size-11 items-center justify-center rounded-2xl bg-[#f0f6ee] text-[#5f9c61]">
            <Sparkles className="size-5" />
          </div>
          <SheetTitle className="text-lg tracking-tight">Assistente Planora</SheetTitle>
          <SheetDescription>
            Futuro agente contextual para operações da plataforma.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
          <div className="mb-5 flex size-16 items-center justify-center rounded-3xl border border-[#e7ede5] bg-white text-[#8db58a] shadow-sm">
            <Bot className="size-7" strokeWidth={1.5} />
          </div>
          <h3 className="mb-2 text-[15px] font-semibold">Integração em desenvolvimento</h3>
          <p className="max-w-[290px] text-[13px] leading-6 text-[#858b86]">
            O agente precisará de um backend com ferramentas autorizadas, trilha de auditoria e limites por empresa.
            Esta tela não faz chamadas simuladas a uma IA.
          </p>
        </div>
        <div className="flex items-start gap-3 border-t px-6 py-5 text-xs leading-5 text-[#7e877f]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#649664]" />
          <span>A chave Gemini ficará somente no servidor, nunca dentro do navegador.</span>
          <ExternalLink className="hidden size-4" aria-hidden />
        </div>
      </SheetContent>
    </Sheet>
  )
}
