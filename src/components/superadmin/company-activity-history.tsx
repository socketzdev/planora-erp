import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Clock3, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { adminClient, AuthApiError, type CompanyActivity } from "@/lib/auth-client"

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  timeZone: "America/Sao_Paulo",
})

function eventName(event: string) {
  const labels: Record<string, string> = {
    "admin.company_created": "Empresa cadastrada",
    "admin.company_updated": "Cadastro atualizado",
    "admin.company_status_changed": "Status da empresa alterado",
    "admin.company_workspace_provisioned": "Ambiente isolado preparado",
  }
  return labels[event] ?? "Alteração administrativa registrada"
}

export function CompanyActivityHistory({ companyId, onAccessRevoked }: {
  companyId: string
  onAccessRevoked: () => void
}) {
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [history, setHistory] = useState<CompanyActivity | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let current = true
    setLoading(true)
    setError("")
    adminClient.companyActivity(companyId, page).then(result => {
      if (!current) return
      setHistory(result)
      if (result.page !== page) setPage(result.page)
    }).catch(reason => {
      if (!current) return
      setHistory(null)
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível carregar o histórico.")
      }
    }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [companyId, page, revision, onAccessRevoked])

  return (
    <section className="min-w-0 rounded-2xl border border-border/80 bg-white p-3.5 sm:p-5" aria-label="Histórico de alterações da empresa" data-company-activity>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Clock3 className="size-4 text-[#188452]" aria-hidden="true" />
          <h3 className="text-[13px] font-semibold">Histórico de alterações</h3>
        </div>
        <Button size="icon-sm" variant="outline" className="size-11 shrink-0 rounded-xl sm:size-8" disabled={loading}
          onClick={() => setRevision(value => value + 1)} aria-label="Atualizar histórico">
          <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} />
        </Button>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Eventos administrativos reais registrados para esta empresa.</p>
      {loading && <div className="mt-4 space-y-2" role="status" aria-label="Carregando histórico"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>}
      {error && !loading && <p role="alert" className="mt-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive">{error}</p>}
      {!loading && !error && history && (
        <>
          {history.events.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">Nenhum evento registrado.</p>
          ) : (
            <ol className="mt-3 divide-y divide-border/60">
              {history.events.map(entry => (
                <li key={entry.id} className="min-w-0 flex flex-col gap-1 py-3 first:pt-1">
                  <p className="text-xs font-medium">{eventName(entry.event)}</p>
                  <div className="flex min-w-0 flex-wrap justify-between gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="min-w-0 break-all">{entry.actorEmail}</span>
                    <time dateTime={new Date(entry.createdAt).toISOString()}>{dateTime.format(entry.createdAt)}</time>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
            <p className="min-w-0 text-[11px] text-muted-foreground">{history.total} evento(s) · página {history.page} de {history.pages}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="icon-sm" className="size-10 rounded-lg sm:size-8" aria-label="Histórico anterior" disabled={loading || page <= 1}
                onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft className="size-4" /></Button>
              <Button variant="outline" size="icon-sm" className="size-10 rounded-lg sm:size-8" aria-label="Próxima página do histórico" disabled={loading || page >= history.pages}
                onClick={() => setPage(value => value + 1)}><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
