import { useEffect, useState } from "react"
import { Building2, Database, LockKeyhole, RefreshCw, ShieldCheck, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { adminClient, AuthApiError, type Company, type CompanyIsolation } from "@/lib/auth-client"
import { TeamManagement } from "@/components/tenant/team-management"
import { CompanyActivityHistory } from "./company-activity-history"

type Props = {
  company: Company | null
  onClose: () => void
  onAccessRevoked: () => void
  onUpdated?: () => void
  readOnly?: boolean
}

export function CompanyIsolationDialog({ company, onClose, onAccessRevoked, onUpdated, readOnly = false }: Props) {
  const [details, setDetails] = useState<CompanyIsolation | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const [preparing, setPreparing] = useState(false)
  const [provisionError, setProvisionError] = useState("")

  useEffect(() => {
    if (!company) return
    let alive = true
    setLoading(true)
    setDetails(null)
    setError("")
    adminClient.companyIsolation(company.id)
      .then(result => {
        if (alive) setDetails(result.isolation)
      })
      .catch(reason => {
        if (!alive) return
        if (reason instanceof AuthApiError && (reason.code === "UNAUTHENTICATED" || reason.code === "FORBIDDEN")) {
          onAccessRevoked()
          return
        }
        setError(reason instanceof Error ? reason.message : "Não foi possível consultar a estrutura.")
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [company, onAccessRevoked, revision])

  async function prepareWorkspace() {
    if (!company || preparing || readOnly) return
    setPreparing(true)
    setProvisionError("")
    try {
      const result = await adminClient.provisionCompany(company.id)
      setDetails(current => current && current.companyId === company.id
        ? { ...current, setupStatus: "ready", workspace: result.workspace } : current)
      setRevision(value => value + 1)
      onUpdated?.()
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setProvisionError(reason instanceof Error ? reason.message : "Não foi possível preparar o ambiente.")
      }
    } finally {
      setPreparing(false)
    }
  }

  return (
    <Dialog open={company !== null} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-h-[min(90vh,760px)] max-w-[660px] overflow-y-auto rounded-[22px] border-border/80 bg-white p-5 shadow-xl sm:p-7">
        <div className="space-y-1.5 pr-8">
          <div className="mb-3 flex size-11 items-center justify-center rounded-xl border border-[#d7ebdd] bg-[#edf8f0] text-[#127a49]">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </div>
          <DialogTitle className="text-xl font-semibold tracking-tight">Estrutura da empresa</DialogTitle>
          <DialogDescription className="text-[12px] leading-relaxed">
            Consulte a separação de dados e os vínculos registrados para esta empresa.
          </DialogDescription>
        </div>

        {loading && (
          <div className="space-y-3" role="status" aria-label="Carregando dados da empresa">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        )}

        {error && !loading && (
          <div role="alert" className="space-y-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4">
            <p className="text-[12px] text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={() => setRevision(value => value + 1)}>
              <RefreshCw className="size-3.5" /> Tentar novamente
            </Button>
          </div>
        )}

        {details && !loading && !error && (
          <div className="space-y-3" data-planora-company-isolation>
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-white p-4">
              <span className="flex size-9 items-center justify-center rounded-lg bg-[#f1f5f2] text-[#37604a]"><Building2 className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold">{details.name}</p>
                <p className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground">{details.companyId}</p>
              </div>
              <Badge variant={details.status === "active" ? "success" : "muted"}>{details.status === "active" ? "Cadastro ativo" : "Cadastro inativo"}</Badge>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border/80 bg-white p-4">
                <Database className="mb-3 size-4 text-[#188452]" />
                <h3 className="text-[12px] font-semibold">Configuração isolada</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Dados identificados por empresa no SQLite.</p>
                <p className="mt-3 text-[11px] text-muted-foreground">Idioma: <span className="font-medium text-foreground">{details.settings.locale ?? "Não informado"}</span></p>
                <p className="mt-1 text-[11px] text-muted-foreground">Moeda: <span className="font-medium text-foreground">{details.settings.currency ?? "Não informada"}</span></p>
                <p className="mt-1 break-words text-[11px] text-muted-foreground">Fuso: <span className="font-medium text-foreground">{details.settings.timezone ?? "Não informado"}</span></p>
              </div>
              <div className="rounded-xl border border-border/80 bg-white p-4">
                <Users className="mb-3 size-4 text-[#188452]" />
                <h3 className="text-[12px] font-semibold">Vínculos de acesso</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Somente usuários explicitamente vinculados podem acessar recursos privados.</p>
                <p className="mt-3 text-[11px] text-muted-foreground">Vínculos: <span className="font-medium text-foreground" data-tenant-member-count>{details.members.total}</span></p>
                <p className="mt-1 text-[11px] text-muted-foreground">Responsáveis: <span className="font-medium text-foreground">{details.members.owners}</span></p>
                <p className="mt-1 text-[11px] text-muted-foreground">Usuários ativos: <span className="font-medium text-foreground">{details.members.active}</span></p>
              </div>
            </div>

            {details.status === "active" ? (
              <div className="rounded-xl border border-border/80 bg-white p-4 sm:p-5">
                <TeamManagement companyId={details.companyId} scope="admin" actorRole={readOnly ? "viewer" : "superadmin"}
                  onAccessRevoked={onAccessRevoked} onChanged={() => setRevision(value => value + 1)} />
              </div>
            ) : <p className="rounded-xl border border-border/80 p-4 text-[12px] text-muted-foreground">
              Ative o cadastro da empresa antes de gerenciar convites e vínculos.
            </p>}
            <div className="rounded-xl border border-[#dcebe0] bg-[#fbfefc] p-4" data-workspace-provisioning>
              <div className="flex items-start gap-3">
                <LockKeyhole className="mt-0.5 size-4 shrink-0 text-[#168251]" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[12px] font-semibold">
                    {details.workspace.status === "ready" ? "Estrutura operacional preparada"
                      : details.workspace.status === "failed" ? "Preparação requer atenção"
                        : "Estrutura operacional pendente"}
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {details.workspace.status === "ready"
                      ? "Workspace isolado criado com sucesso. Categorias, mesas, comandas e PDV ainda precisam ser configurados e desenvolvidos. Nenhuma venda foi criada."
                      : "Prepare o espaço isolado para esta empresa. Isso não cria mesas nem produtos fictícios e não ativa um PDV incompleto."}
                  </p>
                  {details.workspace.status === "ready" && (
                    <p className="pt-1 text-[11px] text-muted-foreground">
                      Versão {details.workspace.schemaVersion} · {details.workspace.counts.categories} categorias · {details.workspace.counts.tables} mesas cadastradas
                    </p>
                  )}
                  {details.workspace.status !== "ready" && details.status === "active" && !readOnly && (
                    <Button type="button" size="sm" disabled={preparing} className="mt-2 bg-[#177c51] text-white hover:bg-[#12643f]"
                      onClick={() => void prepareWorkspace()}>
                      <Database className="size-3.5" /> {preparing ? "Preparando..." : details.workspace.status === "failed" ? "Tentar novamente" : "Preparar ambiente"}
                    </Button>
                  )}
                  {provisionError && <p role="alert" className="mt-2 text-[11px] text-destructive">{provisionError}</p>}
                </div>
              </div>
            </div>
            <CompanyActivityHistory key={details.companyId + ":" + revision} companyId={details.companyId} onAccessRevoked={onAccessRevoked} />
          </div>
        )}
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>Concluir</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
