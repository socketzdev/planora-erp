import { useEffect, useState, type FormEvent } from "react"
import { CheckCircle2, KeyRound, Loader2, RefreshCw, Search, ShieldCheck, ShieldX, UserPlus, UsersRound } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import { PlatformInvitationsPanel } from "./platform-invitations-panel"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  AuthApiError, platformTeamClient,
  type AuthUser, type PlatformAdminRole, type PlatformTeamList, type PlatformTeamMember,
} from "@/lib/auth-client"

const ROLE_LABELS: Record<PlatformAdminRole,string> = {
  owner: "Proprietário",
  admin: "Administrador",
  viewer: "Leitura",
}
const ROLE_DESCRIPTIONS: Record<PlatformAdminRole,string> = {
  owner: "Gestão total: empresas, equipe administrativa e permissões.",
  admin: "Gerencia empresas e suas equipes, sem alterar administradores da plataforma.",
  viewer: "Consulta empresas e relatórios, sem realizar alterações.",
}
const ROLES: PlatformAdminRole[] = ["owner","admin","viewer"]
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })

type Pending =
  | { kind: "grant"; role: PlatformAdminRole }
  | { kind: "role"; role: PlatformAdminRole; member: PlatformTeamMember }
  | { kind: "revoke"; member: PlatformTeamMember }

export function PlatformTeamPage({ user, onAccessRevoked }: {
  user: AuthUser
  onAccessRevoked: () => void
}) {
  const [data, setData] = useState<PlatformTeamList | null>(null)
  const [error, setError] = useState("")
  const [dialogError, setDialogError] = useState("")
  const [success, setSuccess] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [revision, setRevision] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("")
  const [pending, setPending] = useState<Pending | null>(null)
  const [inviteOpen,setInviteOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")

  useEffect(() => {
    const timeout = window.setTimeout(() => { setPage(1); setFilter(search.trim()) }, 300)
    return () => window.clearTimeout(timeout)
  }, [search])

  useEffect(() => {
    let live = true
    setLoading(true)
    setData(null)
    setError("")
    platformTeamClient.list(page, filter)
      .then(response => { if (live) setData(response) })
      .catch(reason => {
        if (!live) return
        if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") onAccessRevoked()
        setError(reason instanceof Error ? reason.message : "Não foi possível buscar a equipe.")
      })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [page, filter, revision, onAccessRevoked])

  // Keep the invite dialog mounted while the parent list refreshes.
  // Authorization still happens for every mutation on the server.
  const canManage = user.platformRole === "owner" && data?.canManage !== false

  function openDialog(next: Pending) {
    setDialogError("")
    setPassword("")
    setCode("")
    if (next.kind !== "grant") setEmail("")
    setPending(next)
  }

  function closeDialog() {
    if (saving) return
    setPending(null)
    setEmail("")
    setPassword("")
    setCode("")
    setDialogError("")
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pending || saving || !canManage) return
    setSaving(true)
    setDialogError("")
    setSuccess("")
    try {
      if (pending.kind === "grant") {
        await platformTeamClient.grant(email.trim(), pending.role, password, code.trim() || undefined)
        setSuccess("Acesso administrativo concedido. As sessões anteriores dessa conta foram encerradas.")
      } else if (pending.kind === "role") {
        await platformTeamClient.changeRole(pending.member.userId, pending.role, password, code.trim() || undefined)
        setSuccess("Cargo atualizado. A pessoa precisará entrar novamente.")
      } else {
        await platformTeamClient.revoke(pending.member.userId, password, code.trim() || undefined)
        setSuccess("Acesso à administração revogado. As sessões anteriores foram encerradas.")
      }
      setPending(null)
      setDialogError("")
      setEmail("")
      setPassword("")
      setCode("")
      setRevision(value => value + 1)
    } catch (reason) {
      setDialogError(reason instanceof Error ? reason.message : "Não foi possível atualizar a equipe.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="min-w-0 space-y-5 pb-8" aria-label="Equipe administrativa" data-planora-platform-team data-planora-ios-page="team">
      <header className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-[21px] font-semibold tracking-tight sm:text-[22px]">Equipe administrativa</h1>
          <p className="max-w-xl text-[13px] leading-relaxed text-muted-foreground">
            Gerencie quem pode administrar o Planora e acompanhe os convites de acesso.
          </p>
        </div>
        <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          {canManage && <Button size="sm" className="col-span-2 h-10 gap-2 sm:order-3 sm:h-9"
            onClick={() => setInviteOpen(true)}>
            <UserPlus className="size-4" aria-hidden="true" /> Convidar administrador
          </Button>}
          {canManage && <Button size="sm" variant="outline" className="col-span-2 h-10 w-full min-w-0 text-[12px] sm:order-2 sm:h-9 sm:w-auto sm:text-sm"
            onClick={() => openDialog({kind:"grant",role:"admin"})}>
            Vincular conta existente
          </Button>}
          <Button variant="outline" size="sm" aria-label="Atualizar"
            className={"h-10 w-10 px-0 sm:order-1 sm:h-9 sm:w-auto sm:px-3 " + (!canManage ? "col-span-2 justify-self-start" : "col-start-2 justify-self-end sm:col-start-auto")} disabled={loading || saving}
            onClick={() => setRevision(value => value + 1)}>
            <RefreshCw className="size-3.5" aria-hidden="true" /> <span className="hidden sm:inline">Atualizar</span>
          </Button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] text-red-700">{error}</div>}
      {success && <div role="status" className="flex items-center gap-2 rounded-xl border border-[#d3e9db] bg-[#f7fcf8] px-4 py-3 text-[12px] text-[#176b47]"><CheckCircle2 className="size-4 shrink-0" />{success}</div>}

      {data && <Card className="gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <CardContent className="grid grid-cols-2 p-0 sm:grid-cols-3">
          {([
            { title:"Administradores",value:data.summary.total,description:"Contas na plataforma" },
            { title:"Proprietários ativos",value:data.summary.owners,description:"Acesso completo" },
            { title:"Somente leitura",value:data.summary.viewers,description:"Acesso de consulta" },
          ] as const).map((metric,index) => (
            <div key={metric.title} className={
              "min-w-0 px-3 py-3 sm:px-5 sm:py-5 " +
              (index === 0 ? "col-span-2 border-b border-border/70 bg-gradient-to-r from-[#f4faf5] to-white sm:col-span-1 sm:border-b-0 sm:border-r " :
                index === 1 ? "border-r border-border/70 sm:border-r " : "")
            }>
              <p className="text-[11px] text-muted-foreground sm:text-[12px]">{metric.title}</p>
              <p className="mt-1 text-[24px] font-semibold tracking-tight tabular-nums sm:mt-1.5 sm:text-[26px]">{metric.value}</p>
              <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground sm:text-[11px]">{metric.description}</p>
            </div>
          ))}
        </CardContent>
      </Card>}

      <Card className="gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <div className="flex min-w-0 flex-col gap-3 border-b border-border/70 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold">
                <UsersRound className="size-4 text-primary" aria-hidden="true" /> Pessoas e cargos
              </h2>
              {data && <Badge variant="outline" className="text-[11px] font-normal">{data.total}</Badge>}
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
              {canManage ? "Gerencie os cargos com confirmação de identidade." : "Seu cargo permite visualizar, mas não alterar acessos."}
            </p>
          </div>
          <div className="relative w-full lg:w-60 xl:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Buscar administrador por e-mail" placeholder="Buscar por e-mail..." value={search}
              onChange={event => setSearch(event.target.value)} className="h-10 pl-9 text-[13px] lg:h-9" maxLength={80} />
          </div>
        </div>
        {loading && <div role="status" aria-label="Carregando administradores" className="space-y-3 p-5">
          <Skeleton className="h-12 w-full"/><Skeleton className="h-12 w-full"/><Skeleton className="h-12 w-full"/>
        </div>}
        {data && !loading && <>
          {data.members.length===0 ? <div className="px-5 py-8 text-center sm:py-10">
            <UsersRound className="mx-auto size-7 text-muted-foreground/50" />
            <p className="mt-3 text-[12px] font-medium">Nenhum administrador encontrado</p>
            <p className="mt-1 text-[12px] text-muted-foreground">{search ? "Experimente outro termo de busca." : "Ainda não há outras contas cadastradas."}</p>
          </div> : <>
            <div className="divide-y divide-border/70 xl:hidden" data-team-mobile-list>
              {data.members.map(member => <article key={member.userId} className="min-w-0 space-y-3 px-3 py-3 sm:px-5 sm:py-4">
                <div className="flex min-w-0 items-start gap-3">
                  <Avatar className="size-9 shrink-0 rounded-xl sm:size-10" aria-hidden="true">
                    <AvatarFallback className="rounded-xl">{member.email.slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="break-all text-[13px] font-semibold leading-5">{member.email}</p>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                      Desde {dateFormat.format(new Date(member.createdAt))}
                    </p>
                  </div>
                  {member.userId === user.id && <Badge variant="secondary" className="shrink-0">Você</Badge>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{ROLE_LABELS[member.role]}</Badge>
                  <Badge variant={member.active ? "success" : "muted"}>{member.active ? "Ativa" : "Inativa"}</Badge>
                  <span className={"inline-flex items-center gap-1 text-[12px] " +
                    (member.mfaEnabled ? "text-[#187a4e]" : "text-amber-700")}>
                    {member.mfaEnabled ? <ShieldCheck className="size-3.5" aria-hidden="true" /> : <ShieldX className="size-3.5" aria-hidden="true" />}
                    {member.mfaEnabled ? "MFA ativo" : "Sem MFA"}
                  </span>
                </div>
                {canManage && member.userId !== user.id && <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-border/60 pt-3">
                  <Select value={member.role} onValueChange={value => openDialog({kind:"role",member,role:value as PlatformAdminRole})} disabled={saving}>
                    <SelectTrigger className="h-10 w-full" aria-label={"Alterar cargo de "+member.email}><SelectValue /></SelectTrigger>
                    <SelectContent>{ROLES.map(role => <SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button variant="outline" size="sm" className="h-10" disabled={saving}
                    onClick={() => openDialog({kind:"revoke",member})} aria-label={"Revogar acesso de "+member.email}>Revogar</Button>
                </div>}
              </article>)}
            </div>
            <div className="hidden xl:block">
            <Table>
              <TableHeader><TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead className="pl-5 text-[11px]">Conta</TableHead>
                <TableHead className="text-[11px]">Cargo</TableHead>
                <TableHead className="text-[11px]">Segurança</TableHead>
                <TableHead className="text-[11px]">Status</TableHead>
                <TableHead className="pr-5 text-right text-[11px]">Ações</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {data.members.map(member => <TableRow key={member.userId}>
                  <TableCell className="min-w-48 py-3 pl-5">
                    <div className="flex items-center gap-2.5">
                      <Avatar className="size-8 rounded-lg" aria-hidden="true">
                        <AvatarFallback className="rounded-lg">{member.email.slice(0, 1).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium">{member.email}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">Desde {dateFormat.format(new Date(member.createdAt))}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="whitespace-nowrap text-[10px]">{ROLE_LABELS[member.role]}</Badge>
                  </TableCell>
                  <TableCell>
                    {member.mfaEnabled
                      ? <span className="inline-flex items-center gap-1 text-[11px] text-[#16804f]"><ShieldCheck className="size-3.5"/> MFA ativo</span>
                      : <span className="inline-flex items-center gap-1 text-[11px] text-amber-700"><ShieldX className="size-3.5"/> Sem MFA</span>}
                  </TableCell>
                  <TableCell><Badge variant={member.active ? "muted" : "outline"}>{member.active ? "Ativa" : "Inativa"}</Badge></TableCell>
                  <TableCell className="pr-5 text-right">
                    {canManage && member.userId!==user.id ? <div className="flex justify-end gap-2">
                      <Select value={member.role} onValueChange={value => openDialog({kind:"role",member,role:value as PlatformAdminRole})} disabled={saving}>
                        <SelectTrigger className="h-8 w-[138px] text-[11px]" aria-label={"Alterar cargo de "+member.email}><SelectValue /></SelectTrigger>
                        <SelectContent>{ROLES.map(role => <SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button variant="outline" size="sm" disabled={saving} onClick={() => openDialog({kind:"revoke",member})}
                        aria-label={"Revogar acesso de "+member.email}>Revogar</Button>
                    </div> : <span className="text-[11px] text-muted-foreground">{member.userId===user.id ? "Você" : "Somente leitura"}</span>}
                  </TableCell>
                </TableRow>)}
              </TableBody>
            </Table>
            </div></>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-3 py-3 text-[12px] text-muted-foreground sm:px-5">
            <span>{data.total} conta(s) · Página {data.page} de {data.pages}</span>
            {data.pages > 1 && <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={data.page<=1} onClick={() => setPage(value => Math.max(1,value-1))}>Anterior</Button>
              <Button variant="outline" size="sm" disabled={data.page>=data.pages} onClick={() => setPage(value => value+1)}>Próxima</Button>
            </div>}
          </div>
        </>}
      </Card>

      {canManage && <PlatformInvitationsPanel user={user} open={inviteOpen} onOpenChange={setInviteOpen}
        onAccessRevoked={onAccessRevoked} onChanged={() => setRevision(n => n + 1)} />}

      <Dialog open={pending !== null} onOpenChange={open => { if (!open) closeDialog() }}>
        <DialogContent
          className="max-h-[min(92dvh,800px)] w-[calc(100%-2rem)] max-w-[480px] gap-0 overflow-y-auto overscroll-contain rounded-2xl p-0 shadow-xl"
          onEscapeKeyDown={event => { if (saving) event.preventDefault() }}
          onPointerDownOutside={event => { if (saving) event.preventDefault() }}
        >
          <div className="border-b border-border/70 px-4 py-4 pr-12 sm:px-7 sm:py-5">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden="true">
                {pending?.kind === "revoke" ? <ShieldX className="size-5" /> :
                  pending?.kind === "grant" ? <UserPlus className="size-5" /> : <ShieldCheck className="size-5" />}
              </span>
              <div className="min-w-0 space-y-1.5">
                <DialogTitle className="text-[17px] font-semibold tracking-tight">
                  {pending?.kind === "grant" ? "Adicionar à equipe" : pending?.kind === "revoke" ? "Revogar acesso" : "Alterar cargo"}
                </DialogTitle>
                <DialogDescription className="text-[12px] leading-relaxed">
                  {pending?.kind === "grant" ? "Vincule uma conta ativa existente à administração do Planora." :
                    pending?.kind === "revoke" ? "A pessoa deixará de acessar o Superadmin imediatamente." :
                    "A nova permissão será aplicada após nova autenticação da pessoa."}
                </DialogDescription>
              </div>
            </div>
          </div>

          {pending && <form className="space-y-5 px-4 py-4 sm:px-7 sm:py-5" onSubmit={event => void confirm(event)}>
            {pending.kind === "grant" ? <div className="space-y-4">
              <Field className="gap-2">
                <FieldLabel htmlFor="platform-member-email">E-mail da conta existente</FieldLabel>
                <Input id="platform-member-email" type="email" required maxLength={254} autoComplete="off"
                  placeholder="admin@exemplo.com" value={email} onChange={event => setEmail(event.target.value)} disabled={saving} />
              </Field>
              <Field className="gap-2">
                <FieldLabel htmlFor="platform-team-role">Cargo inicial</FieldLabel>
                <Select value={pending.role} disabled={saving}
                  onValueChange={value => setPending({kind:"grant",role:value as PlatformAdminRole})}>
                  <SelectTrigger id="platform-team-role" aria-label="Cargo inicial" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map(role => <SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FieldDescription className="text-[12px]">{ROLE_DESCRIPTIONS[pending.role]}</FieldDescription>
              </Field>
            </div> : <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-muted/30 p-3">
              <Avatar className="size-9" aria-hidden="true">
                <AvatarFallback>{pending.member.email.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="break-all text-[13px] font-medium">{pending.member.email}</p>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  {pending.kind === "role" ? ROLE_LABELS[pending.member.role] + " → " + ROLE_LABELS[pending.role] :
                    "O acesso administrativo será revogado"}
                </p>
              </div>
            </div>}

            <Separator />

            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[12px] font-medium text-foreground">
                <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
                Confirmar identidade
              </div>
              <Field className="gap-2">
                <FieldLabel htmlFor="platform-team-password">Confirme sua senha</FieldLabel>
                <Input id="platform-team-password" type="password" value={password} disabled={saving} required
                  autoComplete="current-password" maxLength={1024} onChange={event => setPassword(event.target.value)} />
              </Field>
              {user.mfaEnabled && <Field className="gap-2">
                <FieldLabel htmlFor="platform-team-code">Código do autenticador</FieldLabel>
                <Input id="platform-team-code" inputMode="text" autoComplete="one-time-code" required disabled={saving}
                  placeholder="Código MFA ou recuperação" value={code} maxLength={32} onChange={event => setCode(event.target.value)} />
              </Field>}
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Alterações de acesso exigem sua senha{user.mfaEnabled ? " e autenticador" : ""} e são registradas na auditoria.
              </p>
            </div>

            {dialogError && <FieldError className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-[12px]">
              {dialogError}
            </FieldError>}

            <div className="flex flex-col-reverse gap-2 border-t border-border/70 pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" disabled={saving} onClick={closeDialog}>Cancelar</Button>
              <Button type="submit" variant={pending.kind === "revoke" ? "destructive" : "default"}
                disabled={saving || !password || (pending.kind === "grant" && !email.trim()) || (user.mfaEnabled && !code.trim())}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                Confirmar alteração
              </Button>
            </div>
          </form>}
        </DialogContent>
      </Dialog>
    </section>
  )
}
