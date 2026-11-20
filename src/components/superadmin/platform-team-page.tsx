import { useEffect, useState, type FormEvent } from "react"
import { CheckCircle2, KeyRound, Loader2, RefreshCw, Search, ShieldCheck, ShieldX, UserPlus, UsersRound } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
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

  function closeDialog() {
    if (saving) return
    setPending(null)
    setEmail("")
    setPassword("")
    setCode("")
    setError("")
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pending || saving || !canManage) return
    setSaving(true)
    setError("")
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
      setEmail("")
      setPassword("")
      setCode("")
      setRevision(value => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar a equipe.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-4" aria-label="Equipe administrativa" data-planora-platform-team>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Equipe administrativa</h1>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted-foreground">
            Pessoas com acesso à administração do Planora, separadas das equipes de cada empresa.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={loading || saving} onClick={() => setRevision(value => value + 1)}>
            <RefreshCw className="size-3.5" /> Atualizar
          </Button>
          {canManage && <>
            <Button size="sm" variant="outline" onClick={() => setPending({kind:"grant",role:"admin"})}>
              Vincular conta existente
            </Button>
            <Button size="sm" className="bg-[#167a4e] text-white hover:bg-[#115f3d]"
              onClick={() => setInviteOpen(true)}>
              <UserPlus className="size-4" /> Convidar administrador
            </Button>
          </>}
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] text-red-700">{error}</div>}
      {success && <div role="status" className="flex items-center gap-2 rounded-xl border border-[#d3e9db] bg-[#f7fcf8] px-4 py-3 text-[12px] text-[#176b47]"><CheckCircle2 className="size-4 shrink-0" />{success}</div>}

      {data && <Card className="gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <CardContent className="grid grid-cols-1 divide-y divide-border/60 p-0 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {([
            { title:"Administradores",value:data.summary.total,description:"Total de contas da plataforma" },
            { title:"Proprietários ativos",value:data.summary.owners,description:"Responsáveis pelas permissões" },
            { title:"Somente leitura",value:data.summary.viewers,description:"Sem permissão de escrita" },
          ] as const).map((metric,index) => (
            <div key={metric.title} className={"px-5 py-4 " + (index===0 ? "bg-gradient-to-r from-[#f4fbf5] to-white" : "")}>
              <p className="text-[11px] text-muted-foreground">{metric.title}</p>
              <p className="mt-1.5 text-[24px] font-semibold tracking-tight tabular-nums">{metric.value}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">{metric.description}</p>
            </div>
          ))}
        </CardContent>
      </Card>}

      <Card className="gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold">
              <UsersRound className="size-4 text-[#207e4d]" /> Pessoas e cargos
            </h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {canManage ? "Cargos alterados somente após confirmação da sua identidade." : "Seu cargo permite visualizar, mas não alterar acessos."}
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Buscar administrador por e-mail" placeholder="Buscar por e-mail..." value={search}
              onChange={event => setSearch(event.target.value)} className="h-9 pl-9 text-[12px]" maxLength={80} />
          </div>
        </div>
        {loading && <div role="status" aria-label="Carregando administradores" className="space-y-3 p-5">
          <Skeleton className="h-12 w-full"/><Skeleton className="h-12 w-full"/><Skeleton className="h-12 w-full"/>
        </div>}
        {data && !loading && <>
          {data.members.length===0 ? <div className="px-5 py-14 text-center">
            <UsersRound className="mx-auto size-7 text-muted-foreground/50" />
            <p className="mt-3 text-[12px] font-medium">Nenhum administrador encontrado</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Experimente outro termo de busca.</p>
          </div> : <div className="overflow-x-auto">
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
                      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#eaf5ed] text-[12px] font-semibold uppercase text-[#207e4d]">
                        {member.email.slice(0,1)}
                      </span>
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
                      <Select value={member.role} onValueChange={value => setPending({kind:"role",member,role:value as PlatformAdminRole})} disabled={saving}>
                        <SelectTrigger className="h-8 w-[138px] text-[11px]" aria-label={"Alterar cargo de "+member.email}><SelectValue /></SelectTrigger>
                        <SelectContent>{ROLES.map(role => <SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button variant="outline" size="sm" disabled={saving} onClick={() => setPending({kind:"revoke",member})}
                        aria-label={"Revogar acesso de "+member.email}>Revogar</Button>
                    </div> : <span className="text-[11px] text-muted-foreground">{member.userId===user.id ? "Você" : "Somente leitura"}</span>}
                  </TableCell>
                </TableRow>)}
              </TableBody>
            </Table>
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-3 text-[11px] text-muted-foreground">
            <span>{data.total} conta(s) · Página {data.page} de {data.pages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={data.page<=1} onClick={() => setPage(value => Math.max(1,value-1))}>Anterior</Button>
              <Button variant="outline" size="sm" disabled={data.page>=data.pages} onClick={() => setPage(value => value+1)}>Próxima</Button>
            </div>
          </div>
        </>}
      </Card>

      {canManage && <PlatformInvitationsPanel user={user} open={inviteOpen} onOpenChange={setInviteOpen}
        onAccessRevoked={onAccessRevoked} onChanged={() => setRevision(n => n + 1)} />}

      {data && <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card className="rounded-xl border-border/80 bg-white py-0 shadow-none">
          <CardContent className="space-y-3 p-5">
            <h2 className="text-[14px] font-semibold">Permissões da plataforma</h2>
            {ROLES.map(role => <div key={role} className="border-b border-border/60 py-2 first:pt-0 last:border-0 last:pb-0">
              <p className="text-[12px] font-medium">{ROLE_LABELS[role]}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</p>
            </div>)}
            <p className="border-t border-border/60 pt-3 text-[11px] leading-relaxed text-muted-foreground">
              Convide novos administradores com verificação de WhatsApp, ou vincule uma conta já existente.
              O convite é temporário, de uso único e não concede acesso até ser aceito. A senha do destinatário nunca é compartilhada.
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-xl border-border/80 bg-white py-0 shadow-none">
          <CardContent className="space-y-3 p-5">
            <h2 className="text-[14px] font-semibold">Últimas alterações</h2>
            {data.activity.length===0 ? <p className="text-[11px] text-muted-foreground">Ainda não há alterações registradas.</p>
              : data.activity.map(item => <div key={item.id} className="border-b border-border/60 pb-2 last:border-0">
                <p className="break-words text-[11px] font-medium">{item.targetEmail}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {item.event==="platform.admin_granted" ? "Adicionado" :
                   item.event==="platform.admin_revoked" ? "Acesso revogado" :
                   item.event==="platform.invitation_created" ? "Convite criado" :
                   item.event==="platform.invitation_revoked" ? "Convite revogado" :
                   item.event==="platform.invitation_accepted" ? "Convite aceito" : "Cargo alterado"}
                  {item.details.role ? " · "+ROLE_LABELS[item.details.role] : ""}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  {item.actorEmail} · {dateFormat.format(new Date(item.createdAt))}
                </p>
              </div>)}
          </CardContent>
        </Card>
      </div>}

      <Dialog open={pending!==null} onOpenChange={open => { if (!open) closeDialog() }}>
        <DialogContent>
          <div className="space-y-2">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#eff9f1] text-[#167a4e]"><KeyRound className="size-5"/></div>
            <DialogTitle className="text-[17px] font-semibold tracking-tight">
              {pending?.kind==="grant" ? "Adicionar à equipe" : pending?.kind==="revoke" ? "Revogar acesso" : "Alterar cargo"}
            </DialogTitle>
            <DialogDescription className="text-[12px] leading-relaxed">
              {pending?.kind==="grant" ? "Vincule uma conta ativa existente à administração do Planora." :
               pending?.kind==="revoke" ? "A pessoa deixará de acessar o Superadmin imediatamente." :
               "A nova permissão será aplicada após nova autenticação da pessoa."}
            </DialogDescription>
          </div>
          {pending && <form className="space-y-4" onSubmit={event => void confirm(event)}>
            {pending.kind==="grant" ? <div className="space-y-2">
              <label className="text-[11px] font-semibold" htmlFor="platform-member-email">E-mail da conta existente</label>
              <Input id="platform-member-email" type="email" required maxLength={254} autoComplete="off"
                placeholder="admin@exemplo.com" value={email} onChange={event => setEmail(event.target.value)} disabled={saving} />
              <label className="block pt-2 text-[11px] font-semibold">Cargo inicial</label>
              <Select value={pending.role} disabled={saving}
                onValueChange={value => setPending({kind:"grant",role:value as PlatformAdminRole})}>
                <SelectTrigger aria-label="Cargo inicial"><SelectValue /></SelectTrigger>
                <SelectContent>{ROLES.map(role=><SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">{ROLE_DESCRIPTIONS[pending.role]}</p>
            </div> : <div className="rounded-xl border bg-[#fbfcfb] px-3 py-2.5">
              <p className="break-all text-[12px] font-medium">{pending.member.email}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {pending.kind==="role" ? ROLE_LABELS[pending.member.role]+" → "+ROLE_LABELS[pending.role] : "Remoção do acesso administrativo"}
              </p>
            </div>}
            <div className="space-y-2 border-t pt-4">
              <label htmlFor="platform-team-password" className="text-[11px] font-semibold">Confirme sua senha</label>
              <Input id="platform-team-password" type="password" value={password} disabled={saving} required
                autoComplete="current-password" maxLength={1024} onChange={event=>setPassword(event.target.value)} />
              {user.mfaEnabled && <>
                <label htmlFor="platform-team-code" className="block pt-2 text-[11px] font-semibold">Código do autenticador</label>
                <Input id="platform-team-code" inputMode="numeric" autoComplete="one-time-code" required disabled={saving}
                  placeholder="Código MFA ou recuperação" value={code} maxLength={32} onChange={event=>setCode(event.target.value)} />
              </>}
              <p className="text-[11px] text-muted-foreground">Por segurança, esta alteração exige autenticação recente e será registrada no histórico.</p>
            </div>
            {error && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-[11px] text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={closeDialog}>Cancelar</Button>
              <Button type="submit" disabled={saving || !password || (pending.kind==="grant" && !email.trim()) || (user.mfaEnabled && !code.trim())}
                className="bg-[#167a4e] text-white hover:bg-[#115f3d]">
                {saving && <Loader2 className="size-3.5 animate-spin"/>}
                Confirmar alteração
              </Button>
            </div>
          </form>}
        </DialogContent>
      </Dialog>
    </section>
  )
}
