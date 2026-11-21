import { CheckCircle2, LoaderCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import type { BillingPlan, Company } from "@/lib/auth-client"

export type Phase = "editing" | "creating" | "success" | "error"
export type CreationResult = {
  company: Company
  replayed: boolean
  initialTrial?: { planCode: string; endsAt: number; status: "trialing" }
}

const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "America/Sao_Paulo" })

type Props = {
  phase: Phase
  created: CreationResult | null
  plans: BillingPlan[]
  error: string
  apiErrorCode: string | null
  canRetry: boolean
  isSubmitting: () => boolean
  onFinish: () => void
  onDismissError: () => void
  onCheckCompanies: () => void
  onBackToForm: () => void
  onRetry: () => void
}

export function CompanyCreationProgress({
  phase, created, plans, error, apiErrorCode, canRetry, isSubmitting,
  onFinish, onDismissError, onCheckCompanies, onBackToForm, onRetry,
}: Props) {
  return (
    <Dialog open={phase !== "editing"} onOpenChange={next => {
      if (next || isSubmitting()) return
      if (phase === "success") onFinish()
      else if (phase === "error") onDismissError()
    }}>
      <DialogContent data-company-create-progress showCloseButton={phase !== "creating"}
        onEscapeKeyDown={event => { if (isSubmitting()) event.preventDefault() }}
        onInteractOutside={event => { if (isSubmitting()) event.preventDefault() }}
        className="flex w-[calc(100%-2rem)] max-w-[490px] flex-col items-center gap-4 rounded-[24px] border-border/80 bg-white px-5 pb-6 pt-9 text-center shadow-2xl sm:px-8 sm:pb-8">
        {phase === "creating" ? <>
          <div className="flex size-18 items-center justify-center rounded-[24px] border border-primary/15 bg-primary/5 text-primary">
            <LoaderCircle className="size-9 animate-spin" aria-hidden="true"/>
          </div>
          <DialogTitle className="text-[23px] font-semibold tracking-tight">Criando sua empresa</DialogTitle>
          <DialogDescription className="max-w-sm text-[13px] leading-relaxed">
            Registrando os dados, preparando o ambiente isolado e configurando o acesso selecionado.
          </DialogDescription>
          <div className="w-full rounded-xl border border-border/80 bg-muted/20 px-4 py-3 text-left text-[12px] text-muted-foreground" role="status" aria-live="polite">
            <LoaderCircle className="mr-2 inline size-3.5 animate-spin text-primary"/>
            Aguardando confirmação do servidor...
          </div>
          <p className="text-[11px] text-muted-foreground">Não feche esta janela durante a operação.</p>
        </> : phase === "success" && created ? <>
          <div className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:fade-in motion-safe:duration-500">
            <svg viewBox="0 0 56 56" className="size-12" fill="none" aria-hidden="true">
              <path d="M12 28 L23 39 L44 17" stroke="currentColor" strokeWidth="4.5"
                strokeLinecap="round" strokeLinejoin="round" strokeDasharray="64"
                className="motion-safe:animate-[planora-company-check-draw_700ms_250ms_ease-out_both]"/>
            </svg>
          </div>
          <DialogTitle className="text-[24px] font-semibold tracking-tight">Concluído!</DialogTitle>
          <DialogDescription className="max-w-sm text-[13px] leading-relaxed">
            <strong className="text-foreground">{created.company.name}</strong> foi cadastrada e seu ambiente técnico está preparado.
          </DialogDescription>
          <div className="flex w-full flex-col gap-3 rounded-xl border border-border/80 bg-muted/25 p-4 text-left text-[12px]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Produto</span><span className="font-medium">Planora Food</span>
            </div>
            <Separator/>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Plano</span>
              <span className="font-medium">{created.initialTrial
                ? (plans.find(p => p.code === created.initialTrial?.planCode)?.name ?? created.initialTrial.planCode)
                : created.replayed ? "Cadastro recuperado" : "Sem licença inicial"}</span>
            </div>
            {created.initialTrial && <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Avaliação até</span>
                <span className="font-medium">{date.format(new Date(created.initialTrial.endsAt))}</span>
              </div>
              <p className="text-[11px] text-muted-foreground">Teste técnico, sem cobrança automática.</p>
            </>}
          </div>
          {created.replayed && <p className="text-[11px] leading-relaxed text-muted-foreground">
            A tentativa anterior já tinha criado esta empresa. Nenhum cadastro duplicado foi realizado.
          </p>}
          <Progress value={100} aria-label="Cadastro concluído" className="w-full"/>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <Button type="button" className="h-10 w-full" onClick={onFinish}>
            <CheckCircle2 className="size-4"/> Concluir
          </Button>
        </> : phase === "error" ? <>
          <div className="flex size-18 items-center justify-center rounded-[24px] bg-destructive/10 text-destructive">
            <XCircle className="size-9" aria-hidden="true"/>
          </div>
          <DialogTitle className="text-[22px] font-semibold tracking-tight">Não foi possível criar a empresa</DialogTitle>
          <DialogDescription className="max-w-sm text-[12px] leading-relaxed">
            {apiErrorCode === "IDEMPOTENCY_CONFLICT"
              ? "Há um conflito com uma tentativa anterior. Confira a lista de empresas antes de tentar criar outra."
              : "A operação não foi confirmada. Tente novamente com a mesma chave para evitar cadastros duplicados."}
          </DialogDescription>
          <p role="alert" className="w-full rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-left text-[12px] text-destructive">{error}</p>
          {apiErrorCode === "IDEMPOTENCY_CONFLICT" ? (
            <Button type="button" className="h-10 w-full" onClick={onCheckCompanies}>Fechar e conferir empresas</Button>
          ) : <div className="flex w-full flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="h-10 flex-1" onClick={onBackToForm}>Voltar e revisar</Button>
            <Button type="button" className="h-10 flex-1" disabled={!canRetry}
              onClick={onRetry}>
              <LoaderCircle className="size-4" aria-hidden="true"/> Tentar novamente
            </Button>
          </div>}
        </> : null}
      </DialogContent>
    </Dialog>
  )
}
