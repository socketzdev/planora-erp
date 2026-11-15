import { Bot, BrainCircuit, LockKeyhole, Sparkles, WandSparkles } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Separator } from "@/components/ui/separator"

export function AssistantPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 border-l border-neutral-100 bg-white p-0 sm:max-w-[430px]">
        <SheetHeader className="border-b border-neutral-100 px-6 py-6 text-left">
          <div className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-[14px] bg-[#f1f7f1]"><Sparkles className="size-5 text-[#528a57]"/></div><div><SheetTitle className="text-[17px] tracking-tight">Planora AI</SheetTitle><SheetDescription className="mt-1 text-xs">Seu futuro agente de operações</SheetDescription></div></div>
        </SheetHeader>
        <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
          <div className="flex size-16 items-center justify-center rounded-[22px] bg-[#f5f8f5]"><BrainCircuit className="size-8 text-[#6c9e70]" strokeWidth={1.45}/></div>
          <h3 className="mt-6 text-xl font-semibold tracking-tight">Inteligência integrada à operação.</h3>
          <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">A interface do assistente está pronta para receber a integração Gemini com ferramentas, permissões e confirmações seguras.</p>
          <div className="mt-8 w-full space-y-3 text-left">
            {[{icon:Bot,label:"Compreender pedidos e dados da operação"},{icon:WandSparkles,label:"Sugerir ações e automatizações"},{icon:LockKeyhole,label:"Solicitar aprovação em ações sensíveis"}].map(({icon:Icon,label})=><div key={label} className="flex items-center gap-3 rounded-xl border border-neutral-100 bg-[#fcfdfc] px-4 py-3"><Icon className="size-[17px] text-[#65966c]"/><span className="text-[12px]">{label}</span></div>)}
          </div>
        </div>
        <Separator />
        <div className="space-y-3 p-6"><div className="flex items-center justify-between"><span className="text-xs font-medium">Conexão com agente</span><Badge variant="outline" className="rounded-full text-[10px]">Não configurada</Badge></div><p className="text-[11px] leading-relaxed text-muted-foreground">Nenhuma mensagem é enviada a um modelo nesta versão. A chave do Gemini deverá ficar exclusivamente no servidor.</p></div>
      </SheetContent>
    </Sheet>
  )
}
