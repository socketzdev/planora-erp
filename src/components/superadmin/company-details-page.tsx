import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react"
import {
  ArrowLeft, ArrowRight, Building2, CalendarDays, CheckCircle2, Database,
  Ellipsis, ExternalLink, Globe2, LockKeyhole, Pencil, RefreshCw, Settings2, ShieldCheck, Trash2,
  UsersRound,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { prepareCompanyImage } from "@/lib/company-branding-image"
import { Skeleton } from "@/components/ui/skeleton"
import { TeamManagement } from "@/components/tenant/team-management"
import { adminClient, AuthApiError, type AdminCompanyDetails } from "@/lib/auth-client"
import { CompanyActivityHistory } from "./company-activity-history"
import { EditCompanyDialog } from "./edit-company-dialog"
import { CompanyProfileMedia } from "./company-profile-media"

type Props = {
  companyId: string
  view: "details" | "panel"
  readOnly: boolean
  canDelete: boolean
  refreshKey: number
  onBack: () => void
  onDetails: () => void
  onOpenPanel: () => void
  onUpdated: () => void
  onAccessRevoked: () => void
}

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo",
})
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-[11px] font-medium text-muted-foreground">{label}</dt>
      <dd className="break-words text-[13px] font-medium text-foreground">{children}</dd>
    </div>
  )
}

function Tile({ icon: Icon, label, value, note }: {
  icon: typeof Building2; label: string; value: string; note: string
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-[#e7ede8] bg-white p-4 shadow-[0_2px_10px_rgba(0,0,0,.018)]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
        <Icon className="size-4 text-[#22825a]" aria-hidden="true" />
      </div>
      <p className="mt-3 break-words text-xl font-semibold tracking-[-.04em]">{value}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{note}</p>
    </div>
  )
}

function accessStatus(data: AdminCompanyDetails) {
  if (data.company.status !== "active") return "Cadastro inativo"
  const labels: Record<string, string> = {
    unassigned: "Sem licença", trialing: "Em teste", active: "Licença ativa",
    past_due: "Pagamento pendente", grace: "Em carência", suspended: "Suspensa",
    canceled: "Cancelada", company_inactive: "Cadastro inativo",
  }
  return labels[data.subscription.status] ?? "Indisponível"
}

export function CompanyDetailsPage({
  companyId, view, readOnly, canDelete, refreshKey, onBack, onDetails,
  onOpenPanel, onUpdated, onAccessRevoked,
}: Props) {
  const [data, setData] = useState<AdminCompanyDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState(false)
  const [statusDialog, setStatusDialog] = useState(false)
  const [deleteDialog, setDeleteDialog] = useState(false)
  const [confirmName, setConfirmName] = useState("")
  const [deleteError, setDeleteError] = useState("")
  const logoInput = useRef<HTMLInputElement>(null)
  const bannerInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState("")
  const [timezone, setTimezone] = useState("")

  useEffect(() => {
    let live = true
    setLoading(true)
    setData(null) // Never render details from a previously selected tenant.
    setError("")
    adminClient.companyDetails(companyId)
      .then(result => {
        if (!live) return
        setData(result.details)
        setTimezone(result.details.isolation.settings.timezone ?? "")
      })
      .catch(reason => {
        if (!live) return
        setData(null)
        if (reason instanceof AuthApiError &&
          ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
          onAccessRevoked()
          return
        }
        setError(reason instanceof AuthApiError && reason.code === "COMPANY_NOT_FOUND"
          ? "Empresa não encontrada ou indisponível."
          : reason instanceof Error ? reason.message : "Não foi possível consultar a empresa.")
      })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [companyId, revision, refreshKey, onAccessRevoked])

  function reload() {
    setActionError("")
    setRevision(value => value + 1)
    onUpdated()
  }

  async function saveTimezone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data || busy || readOnly || data.company.status !== "active") return
    const next = timezone.trim()
    if (next === data.isolation.settings.timezone) return
    setBusy(true)
    setActionError("")
    try {
      await adminClient.updateCompanyTimezone(companyId, next)
      reload()
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setActionError(reason instanceof Error ? reason.message : "Não foi possível salvar o fuso.")
      }
    } finally { setBusy(false) }
  }

  async function toggleStatus() {
    if (!data || readOnly || busy) return
    setBusy(true)
    setActionError("")
    try {
      await adminClient.setCompanyStatus(companyId,
        data.company.status === "active" ? "inactive" : "active")
      setStatusDialog(false)
      reload()
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setActionError(reason instanceof Error ? reason.message : "Não foi possível alterar o status.")
      }
    } finally { setBusy(false) }
  }

  async function updateProfileImage(event: ChangeEvent<HTMLInputElement>, kind: "logo" | "banner") {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file || !data || readOnly || busy) return
    setBusy(true)
    setActionError("")
    try {
      const image = await prepareCompanyImage(file, kind)
      await adminClient.updateCompany(companyId, kind === "logo" ? { logo: image } : { banner: image })
      reload()
    } catch (reason) {
      if (reason instanceof AuthApiError &&
          ["UNAUTHENTICATED", "FORBIDDEN", "MFA_ENROLLMENT_REQUIRED"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setActionError(reason instanceof Error ? reason.message : "Não foi possível atualizar a imagem.")
      }
    } finally { setBusy(false) }
  }

  async function confirmDelete() {
    if (!data || busy || readOnly || !canDelete || data.company.status !== "inactive" ||
        confirmName !== data.company.name) return
    setBusy(true)
    setDeleteError("")
    try {
      await adminClient.deleteCompany(companyId, confirmName)
      setDeleteDialog(false)
      onUpdated()
      onBack()
    } catch (reason) {
      if (reason instanceof AuthApiError &&
          ["UNAUTHENTICATED", "FORBIDDEN", "MFA_ENROLLMENT_REQUIRED"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setDeleteError(reason instanceof Error ? reason.message : "Não foi possível excluir a empresa.")
      }
    } finally { setBusy(false) }
  }

  const active = data?.company.status === "active"
  const workspace = data?.isolation.workspace
  const settings = data?.isolation.settings
  const panel = view === "panel"
  const canManage = Boolean(active && !readOnly)

  return (
    <section data-planora-ios-page="company-details" className="space-y-5" aria-label={panel ? "Painel administrativo da empresa" : "Detalhes da empresa"}
      data-company-page={view} data-company-id={companyId}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-[12px] text-muted-foreground">
          <Button type="button" variant="ghost" size="sm" onClick={onBack} className="h-8 px-2">
            <ArrowLeft className="size-4" /> Empresas
          </Button>
          <span aria-hidden="true">/</span>
          {panel ? (
            <Button type="button" variant="ghost" size="sm" onClick={onDetails} className="h-8 max-w-[140px] truncate px-2">
              Detalhes
            </Button>
          ) : <span>Detalhes</span>}
          {panel && <><span aria-hidden="true">/</span><span className="font-medium text-foreground">Painel</span></>}
        </div>
        <Button type="button" variant="outline" size="sm" disabled={loading || busy}
          onClick={() => setRevision(value => value + 1)}>
          <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} />
          Atualizar empresa
        </Button>
      </div>

      {loading && <div className="space-y-4" role="status" aria-label="Carregando detalhes da empresa">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <div className="grid gap-3 sm:grid-cols-3"><Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" /><Skeleton className="h-32 rounded-xl" /></div>
      </div>}
      {error && !loading && <Card className="border-red-200 bg-white shadow-none">
        <CardContent className="space-y-3 p-5">
          <p role="alert" className="text-sm text-destructive">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setRevision(v => v + 1)}>Tentar novamente</Button>
        </CardContent>
      </Card>}

      {data && !loading && <div className="space-y-5">
        <div data-company-details-profile className="overflow-hidden rounded-[22px] border border-[#e2eae4] bg-white">
          <CompanyProfileMedia name={data.company.name}
            logo={data.branding?.logo} banner={data.branding?.banner}
            onEditLogo={!readOnly ? () => logoInput.current?.click() : undefined}
            onEditBanner={!readOnly ? () => bannerInput.current?.click() : undefined}
            imageBusy={busy}/>
          {!readOnly && <>
            <input type="file" className="hidden" ref={logoInput} accept="image/png,image/jpeg,image/webp"
              aria-label="Selecionar nova logo" onChange={event => void updateProfileImage(event, "logo")}/>
            <input type="file" className="hidden" ref={bannerInput} accept="image/png,image/jpeg,image/webp"
              aria-label="Selecionar novo banner" onChange={event => void updateProfileImage(event, "banner")}/>
          </>}
          <div className="flex flex-col gap-5 px-5 pb-6 pt-2 sm:px-7 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              {panel && <div className="mb-3"><Badge variant="outline">Visão administrativa</Badge></div>}
              <h1 className="max-w-full break-words text-[26px] font-semibold tracking-[-.055em] sm:text-[30px]">
                {data.company.name}
              </h1>
              <p className="mt-1 max-w-xl whitespace-pre-wrap break-words text-[12px] leading-relaxed text-muted-foreground">
                {data.branding?.description || (panel ? "Acompanhamento e gestão administrativa desta empresa." :
                  "Informações registradas, permissões, licença e ambiente da empresa.")}
              </p>
              {data.branding?.website && <a href={data.branding.website} target="_blank" rel="noopener noreferrer"
                className="mt-2 inline-flex max-w-full items-center gap-1.5 break-all text-[12px] font-medium text-[#3f8c56] underline-offset-4 hover:underline">
                <Globe2 className="size-3.5 shrink-0" aria-hidden="true" />{data.branding.website}
              </a>}
              <p className="mt-3 break-all font-mono text-[10px] text-muted-foreground">ID {data.company.id}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {!panel && <>
                {!readOnly && <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil className="size-3.5" /> Editar cadastro
                </Button>}
                <Button type="button" size="sm" onClick={onOpenPanel} className="bg-[#147b4b] text-white hover:bg-[#0d663d]">
                  Abrir painel <ArrowRight className="size-3.5" />
                </Button>
              </>}
              {panel && <Button variant="outline" size="sm" onClick={onDetails}>
                <ExternalLink className="size-3.5" /> Ver detalhes
              </Button>}
            </div>
          </div>
        </div>

        {actionError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-700">{actionError}</p>}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile icon={ShieldCheck} label="Situação" value={active ? "Ativa" : "Inativa"}
            note="Situação do cadastro administrativo" />
          <Tile icon={UsersRound} label="Pessoas vinculadas" value={String(data.isolation.members.total)}
            note={String(data.isolation.members.owners) + " responsável(is) · " +
              String(data.isolation.members.active) + " ativo(s)"} />
          <Tile icon={LockKeyhole} label="Licenciamento" value={accessStatus(data)}
            note={data.subscription.planCode ? "Plano " + data.subscription.planCode : "Nenhum plano atribuído"} />
          <Tile icon={Database} label="Ambiente técnico"
            value={workspace?.status === "ready" ? "Preparado" : "Pendente"}
            note="Estrutura técnica, não operação comercial" />
        </div>

        {!panel ? (
          <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <Card className="min-w-0 rounded-2xl border-border/80 bg-white py-5 shadow-none">
              <CardContent className="space-y-5 px-5">
                <div className="flex items-center gap-2">
                  <Building2 className="size-4 text-[#16804f]" />
                  <h2 className="text-sm font-semibold">Cadastro da empresa</h2>
                </div>
                <dl className="grid gap-5 sm:grid-cols-2">
                  <Info label="Nome">{data.company.name}</Info>
                  <Info label="Telefone">{data.company.phone || "Não informado"}</Info>
                  <Info label="Endereço interno">{data.slug}</Info>
                  <Info label="Data de cadastro">{dateFormat.format(data.company.createdAt)}</Info>
                  <Info label="Cadastrada por">{data.createdByEmail}</Info>
                  <Info label="Moeda">{settings?.currency ?? "Não informada"}</Info>
                  <Info label="Idioma">{settings?.locale ?? "Não informado"}</Info>
                  <Info label="Fuso horário">{settings?.timezone ?? "Não informado"}</Info>
                </dl>
                {!readOnly && <div className="flex justify-end border-t border-border/70 pt-4">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon-sm" variant="outline" aria-label="Ações da empresa" title="Ações da empresa"
                        data-company-actions-menu className="size-9 rounded-xl border-zinc-200 bg-white">
                        <Ellipsis className="size-4" aria-hidden="true"/>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-48">
                      <DropdownMenuItem disabled={busy} onSelect={() => setStatusDialog(true)}>
                        {active ? "Desativar empresa" : "Ativar empresa"}
                      </DropdownMenuItem>
                      {canDelete && <>
                        <DropdownMenuSeparator/>
                        <DropdownMenuItem disabled={busy} className="text-red-600 focus:bg-red-50 focus:text-red-700"
                          onSelect={() => { setConfirmName(""); setDeleteError(""); setDeleteDialog(true) }}>
                          <Trash2 className="size-4" aria-hidden="true"/> Excluir empresa
                        </DropdownMenuItem>
                      </>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>}
              </CardContent>
            </Card>
            <div className="min-w-0 space-y-4">
              <Card className="rounded-2xl border-border/80 bg-white py-5 shadow-none">
                <CardContent className="space-y-3 px-5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold"><Database className="size-4 text-[#16804f]" /> Ambiente</h2>
                  <p className="text-xs text-muted-foreground">O espaço técnico da empresa é isolado por identificador.</p>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f8faf8] p-3 text-xs">
                    <span>Categorias cadastradas</span><strong className="text-right">{workspace?.counts.categories ?? 0}</strong>
                    <span>Mesas cadastradas</span><strong className="text-right">{workspace?.counts.tables ?? 0}</strong>
                    <span>Versão do ambiente</span><strong className="text-right">{workspace?.schemaVersion ?? "—"}</strong>
                  </div>
                  {canManage && workspace?.status !== "ready" && <Button size="sm" variant="outline" disabled={busy}
                    onClick={() => void (async () => {
                      setBusy(true); setActionError("")
                      try { await adminClient.provisionCompany(companyId); reload() }
                      catch (reason) {
                        if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN"].includes(reason.code))
                          onAccessRevoked()
                        else setActionError(reason instanceof Error ? reason.message : "Falha na preparação.")
                      }
                      finally { setBusy(false) }
                    })()}>
                    Preparar ambiente
                  </Button>}
                </CardContent>
              </Card>
              <Card className="rounded-2xl border-border/80 bg-white py-5 shadow-none">
                <CardContent className="space-y-3 px-5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold"><Globe2 className="size-4 text-[#16804f]" /> Licença</h2>
                  <p className="text-xs text-muted-foreground">Contrato de acesso, sem pagamentos fictícios.</p>
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <Info label="Plano">{data.subscription.planCode || "Não atribuído"}</Info>
                    <Info label="Origem">{data.subscription.source || "—"}</Info>
                    <Info label="Valor mensal de referência">{data.subscription.contract?.monthlyCents != null ?
                      money.format(data.subscription.contract.monthlyCents / 100) : "—"}</Info>
                    <Info label="Término previsto">{data.subscription.endsAt ?
                      dateFormat.format(data.subscription.endsAt) : "Não definido"}</Info>
                    <Info label="Máximo de usuários">{data.subscription.contract?.maxUsers ?? "—"}</Info>
                    <Info label="Máximo de terminais">{data.subscription.contract?.maxTerminals ?? "—"}</Info>
                    <Info label="Unidades no contrato">{data.subscription.contract?.locations ?? "—"}</Info>
                    <Info label="Prazo de carência">{data.subscription.graceUntil ?
                      dateFormat.format(data.subscription.graceUntil) : "Não definido"}</Info>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-[#dcebe1] bg-[#fbfdfb] p-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#188250]" />
                <div>
                  <h2 className="text-[13px] font-semibold">Acesso administrativo à empresa</h2>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                    Você está visualizando a gestão desta empresa como Superadmin, sem assumir a identidade
                    do proprietário. Equipe, configurações e histórico usam APIs autorizadas por empresa.
                    PDV, comandas e operação Food ainda não estão disponíveis.
                  </p>
                  {!active && <p className="mt-2 text-xs font-medium text-amber-700">
                    Cadastro inativo: ações operacionais e gestão de equipe permanecem bloqueadas.
                  </p>}
                </div>
              </div>
            </div>
            <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,1fr)]">
              <div className="min-w-0 space-y-4">
                <Card className="min-w-0 rounded-2xl border-border/80 bg-white py-5 shadow-none">
                  <CardContent className="px-5">
                    {active
                      ? <TeamManagement key={companyId} companyId={companyId} scope="admin"
                          actorRole={readOnly ? "viewer" : "superadmin"}
                          onAccessRevoked={onAccessRevoked} onChanged={reload} />
                      : <div className="space-y-2">
                          <h2 className="text-sm font-semibold">Equipe e permissões</h2>
                          <p className="text-xs text-muted-foreground">Ative o cadastro para gerenciar a equipe.</p>
                        </div>}
                  </CardContent>
                </Card>
              </div>
              <div className="min-w-0 space-y-4">
                <Card className="min-w-0 rounded-2xl border-border/80 bg-white py-5 shadow-none">
                  <CardContent className="space-y-4 px-5">
                    <div className="flex items-center gap-2">
                      <Settings2 className="size-4 text-[#188250]" />
                      <h2 className="text-sm font-semibold">Configurações da empresa</h2>
                    </div>
                    <dl className="grid grid-cols-2 gap-3">
                      <Info label="Idioma">{settings?.locale ?? "—"}</Info>
                      <Info label="Moeda">{settings?.currency ?? "—"}</Info>
                    </dl>
                    <form className="space-y-2" onSubmit={event => void saveTimezone(event)}>
                      <label htmlFor="company-admin-timezone" className="text-xs font-medium">Fuso horário</label>
                      <Input id="company-admin-timezone" value={timezone}
                        onChange={event => setTimezone(event.target.value)}
                        disabled={!canManage || busy} maxLength={64}
                        placeholder="America/Sao_Paulo" autoComplete="off" />
                      <p className="text-[11px] text-muted-foreground">Utilize um fuso válido, por exemplo America/Sao_Paulo ou UTC.</p>
                      {canManage && <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" size="sm" disabled={busy}
                          onClick={() => setTimezone(settings?.timezone ?? "")}>Cancelar</Button>
                        <Button type="submit" size="sm" disabled={busy || !timezone.trim() ||
                          timezone.trim() === settings?.timezone}>
                          <CheckCircle2 className="size-3.5" /> {busy ? "Salvando..." : "Salvar fuso"}
                        </Button>
                      </div>}
                    </form>
                  </CardContent>
                </Card>
                <Card className="rounded-2xl border-border/80 bg-white py-5 shadow-none">
                  <CardContent className="space-y-3 px-5">
                    <h2 className="flex items-center gap-2 text-sm font-semibold">
                      <CalendarDays className="size-4 text-[#188250]" /> Estrutura e licença
                    </h2>
                    <dl className="grid gap-3">
                      <Info label="Ambiente">{workspace?.status === "ready" ? "Preparado" : "Pendente"}</Info>
                      <Info label="Licença">{accessStatus(data)}</Info>
                      <Info label="Equipe ativa">{data.isolation.members.active}</Info>
                    </dl>
                  </CardContent>
                </Card>
              </div>
            </div>
          </>
        )}
        <CompanyActivityHistory key={companyId + ":" + revision + ":" + refreshKey}
          companyId={companyId} onAccessRevoked={onAccessRevoked} />
      </div>}

      <EditCompanyDialog company={editing ? data?.company ?? null : null}
        onClose={() => setEditing(false)} onAccessRevoked={onAccessRevoked}
        onUpdated={() => { setEditing(false); reload() }} />

      <Dialog open={deleteDialog} onOpenChange={open => {
        if (!busy) { setDeleteDialog(open); if (!open) { setConfirmName(""); setDeleteError("") } }
      }}>
        <DialogContent className="max-w-md rounded-2xl" data-company-delete-dialog>
          <DialogTitle className="text-[18px] font-semibold">Excluir empresa definitivamente?</DialogTitle>
          <DialogDescription className="text-[12px] leading-relaxed">
            Esta ação apaga o cadastro e os dados vinculados de maneira irreversível.
            Empresas com faturas ou contratos de pagamento não podem ser excluídas por aqui.
          </DialogDescription>
          {data && <>
            {active && <p role="status" className="rounded-lg bg-amber-50 p-3 text-[12px] text-amber-800">
              Desative a empresa antes de continuar.
            </p>}
            <label htmlFor="confirm-delete-company-name" className="text-[12px] font-medium">
              Digite <strong className="select-all">{data.company.name}</strong> para confirmar
            </label>
            <Input id="confirm-delete-company-name" value={confirmName} autoComplete="off" autoCapitalize="off"
              spellCheck={false} placeholder="Nome exato da empresa" disabled={busy}
              onChange={event => {setConfirmName(event.target.value);setDeleteError("")}}
              className="h-11 rounded-xl border-zinc-200" />
          </>}
          {deleteError && <p role="alert" className="text-[12px] text-destructive">{deleteError}</p>}
          <div className="flex justify-end gap-2 pt-3">
            <Button variant="outline" disabled={busy} onClick={() => setDeleteDialog(false)}>Cancelar</Button>
            <Button variant="destructive" disabled={busy || !data || active || confirmName !== data.company.name}
              onClick={() => void confirmDelete()}>
              {busy ? "Excluindo..." : "Excluir definitivamente"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={statusDialog} onOpenChange={open => { if (!busy) setStatusDialog(open) }}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogTitle>{active ? "Desativar empresa?" : "Ativar empresa?"}</DialogTitle>
          <DialogDescription>
            {active ? "O cadastro ficará inativo e o acesso dos membros será bloqueado." :
              "O cadastro será reativado. Os vínculos existentes não serão recriados ou alterados."}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setStatusDialog(false)}>Cancelar</Button>
            <Button disabled={busy} onClick={() => void toggleStatus()}>
              {busy ? "Salvando..." : "Confirmar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
