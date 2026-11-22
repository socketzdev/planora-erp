import { useEffect, useState, type FormEvent } from "react"
import { Check, Copy, Link2, Loader2, RefreshCw, ShieldCheck, UserMinus, UserPlus, UsersRound, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { AuthApiError, teamClient, type TeamRole, type TeamList, type TeamScope } from "@/lib/auth-client"

export const ROLE_LABELS: Record<TeamRole, string> = {
  owner: "Proprietário",
  manager: "Gerente",
  waiter: "Garçom",
  cashier: "Caixa",
  courier: "Entregador",
  viewer: "Legado (leitura)",
}

type Props = {
  companyId: string
  scope: TeamScope
  actorRole: "superadmin" | TeamRole
  currentUserId?: string
  onAccessRevoked?: () => void
  onChanged?: () => void
}

type Pending = { kind: "remove"; userId: string; email: string }
  | { kind: "role"; userId: string; email: string; role: TeamRole }
  | { kind: "revoke"; id: string; email: string }

function allowed(role: Props["actorRole"]): TeamRole[] {
  if (role === "superadmin") return ["owner","manager","waiter","cashier","courier","viewer"]
  if (role === "owner") return ["manager","waiter","cashier","courier","viewer"]
  if (role === "manager") return ["waiter","cashier","courier","viewer"]
  return []
}

export function TeamManagement({ companyId, scope, actorRole, currentUserId, onAccessRevoked, onChanged }: Props) {
  const [data, setData] = useState<TeamList | null>(null)
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState("")
  const [ownerPhone, setOwnerPhone] = useState("")
  const [role, setRole] = useState<TeamRole>(actorRole === "superadmin" ? "owner" : actorRole === "manager" ? "waiter" : "manager")
  const [inviteLink, setInviteLink] = useState("")
  const [copied, setCopied] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)

  useEffect(() => {
    let live = true
    setLoading(true)
    setError("")
    teamClient.list(companyId,scope)
      .then(value => { if (live) setData(value) })
      .catch(reason => {
        if (!live) return
        setData(null) // Fail closed: never keep a previous team visible after a denied refresh.
        if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") onAccessRevoked?.()
        setError(reason instanceof Error ? reason.message : "Não foi possível carregar a equipe.")
      })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [companyId, scope, refresh, onAccessRevoked])

  useEffect(() => {
    setInviteLink("")
    setCopied(false)
    setPending(null)
    setData(null)
  }, [companyId, scope])

  const canManage = allowed(actorRole)
  const canInvite = canManage.filter(value => value !== "viewer")

  async function submitInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError("")
    setInviteLink("")
    setCopied(false)
    try {
      const result = await teamClient.invite(companyId,scope,email.trim(),role,
        actorRole === "superadmin" && role === "owner" ? ownerPhone.trim() : undefined)
      setInviteLink(window.location.origin + "/#invite=" + result.invitation.token)
      setEmail("")
      setOwnerPhone("")
      setRefresh(value => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível convidar a pessoa.")
    } finally { setBusy(false) }
  }

  async function confirmAction() {
    if (!pending || busy) return
    setBusy(true)
    setError("")
    try {
      if (pending.kind === "role") await teamClient.changeRole(companyId,scope,pending.userId,pending.role)
      if (pending.kind === "remove") await teamClient.remove(companyId,scope,pending.userId)
      if (pending.kind === "revoke") await teamClient.revokeInvite(companyId,scope,pending.id)
      setPending(null)
      setRefresh(value => value + 1)
      onChanged?.()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar o acesso.")
      setPending(null)
    } finally { setBusy(false) }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink)
      setCopied(true)
    } catch {
      setError("Não foi possível copiar automaticamente. Copie o link no campo abaixo.")
    }
  }

  return (
    <section className="space-y-4" aria-label="Equipe da empresa" data-planora-team data-planora-ios-group="tenant-team">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-[13px] font-semibold"><UsersRound className="size-4 text-[#16804f]" /> Equipe e permissões</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Acesso separado por empresa. Nenhuma conta recebe privilégios automaticamente.</p>
        </div>
        <Button type="button" size="sm" variant="outline" aria-label="Atualizar equipe" disabled={busy || loading}
          onClick={() => setRefresh(value => value + 1)}>
          <RefreshCw className="size-3.5" /> Atualizar
        </Button>
      </div>
      {error && <p role="alert" className="rounded-lg border border-destructive/20 bg-red-50 px-3 py-2 text-[12px] text-destructive">{error}</p>}
      {loading && <div className="space-y-2" role="status" aria-label="Carregando equipe">
        <Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" />
      </div>}
      {data && !loading && (
        <>
          <div className="overflow-hidden rounded-xl border border-border/80 bg-white">
            {data.members.length === 0 ? (
              <div className="px-4 py-5 text-center">
                <ShieldCheck className="mx-auto mb-2 size-5 text-[#16804f]" />
                <p className="text-[12px] font-medium">Nenhuma pessoa vinculada</p>
                <p className="mt-1 text-[11px] text-muted-foreground">Convide primeiro o proprietário responsável por esta empresa.</p>
              </div>
            ) : data.members.map(member => (
              <div key={member.userId} className="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-3 last:border-0">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#edf8f1] text-[#16804f]">
                  <UsersRound className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium">{member.email}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{ROLE_LABELS[member.role]}</p>
                </div>
                {!member.active && <Badge variant="muted">Conta inativa</Badge>}
                {member.userId !== currentUserId && canManage.includes(member.role) ? (
                  <div className="flex items-center gap-2">
                    <Select value={member.role} disabled={busy}
                      onValueChange={value => setPending({kind:"role",userId:member.userId,email:member.email,role:value as TeamRole})}>
                      <SelectTrigger className="h-8 w-[134px]" aria-label={"Alterar cargo de " + member.email}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[member.role,...canManage.filter(r => r !== member.role)].map(r => (
                          <SelectItem key={r} value={r} disabled={!canManage.includes(r)}>{ROLE_LABELS[r]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button variant="ghost" size="icon-sm" disabled={busy}
                      aria-label={"Remover " + member.email}
                      onClick={() => setPending({kind:"remove",userId:member.userId,email:member.email})}>
                      <UserMinus className="size-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                ) : <Badge variant="outline">{ROLE_LABELS[member.role]}</Badge>}
              </div>
            ))}
          </div>

          {canInvite.length > 0 && (
            <form onSubmit={submitInvitation} className="space-y-3 rounded-xl border border-[#dcebe0] bg-[#fbfefc] p-4" aria-label="Convidar para a equipe">
              <div>
                <p className="flex items-center gap-2 text-[12px] font-semibold"><UserPlus className="size-4 text-[#188452]" /> Convidar pessoa</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Crie um link exclusivo com validade de 48 horas. Envie-o diretamente à pessoa certa por um canal confiável.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_155px]">
                <Input type="email" aria-label="E-mail do convidado" placeholder="pessoa@empresa.com"
                  value={email} onChange={e => setEmail(e.target.value)} maxLength={254} disabled={busy} required />
                <Select value={role} onValueChange={value => setRole(value as TeamRole)} disabled={busy}>
                  <SelectTrigger aria-label="Cargo do convite"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {canInvite.map(value => <SelectItem key={value} value={value}>{ROLE_LABELS[value]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {actorRole === "superadmin" && role === "owner" && (
                <div className="space-y-1.5">
                  <label htmlFor="planora-owner-phone" className="text-[11px] font-semibold">WhatsApp do proprietário</label>
                  <Input id="planora-owner-phone" type="tel" disabled={busy}
                    autoComplete="tel" maxLength={40} placeholder="+5516999999999" value={ownerPhone}
                    onChange={event => setOwnerPhone(event.target.value)}
                    pattern="\+[1-9][0-9]{9,14}" title="Use o formato internacional, por exemplo +5516999999999" />
                  <p className="text-[11px] text-muted-foreground">
                    Para criar uma conta nova em produção, informe este WhatsApp para verificação pela Meta.
                    Sem telefone, o convite só pode ser aceito por uma conta já existente.
                  </p>
                </div>
              )}
              <Button size="sm" type="submit" disabled={busy || !email.trim()}
                className="bg-[#177c51] text-white hover:bg-[#12643f]">
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Link2 className="size-3.5" />}
                Criar link de convite
              </Button>
              {inviteLink && (
                <div className="space-y-2 rounded-lg border border-emerald-200 bg-white p-3" role="status">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#15784a]">
                    <Check className="size-3.5" /> Convite criado. Copie agora: o link não será mostrado novamente.
                  </p>
                  <Input aria-label="Link de convite" readOnly value={inviteLink} onFocus={e => e.target.select()} className="text-[11px]" />
                  <Button type="button" size="sm" variant="outline" onClick={() => void copyInvite()}>
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{copied ? "Copiado" : "Copiar link"}
                  </Button>
                </div>
              )}
            </form>
          )}

          <div className="space-y-2">
            <h4 className="text-[12px] font-semibold">Convites pendentes ({data.invitations.length})</h4>
            {data.invitations.length === 0 ? <p className="text-[11px] text-muted-foreground">Nenhum convite aguardando aceitação.</p>
              : data.invitations.map(invitation => (
                <div key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-medium">{invitation.email}</p>
                    <p className="text-[11px] text-muted-foreground">{ROLE_LABELS[invitation.role]} · até {new Date(invitation.expiresAt).toLocaleString("pt-BR")}</p>
                  </div>
                  {canManage.includes(invitation.role) && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPending({kind:"revoke",id:invitation.id,email:invitation.email})}>
                      <X className="size-3.5" /> Revogar
                    </Button>
                  )}
                </div>
              ))}
          </div>
        </>
      )}

      {pending && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3" role="alertdialog" aria-label="Confirmar alteração de equipe">
          <p className="text-[12px] font-semibold">Confirmar alteração de acesso?</p>
          <p className="break-words text-[11px] text-muted-foreground">
            {pending.kind === "role" ? "Alterar " + pending.email + " para " + ROLE_LABELS[pending.role] + "."
              : pending.kind === "remove" ? "Remover o acesso de " + pending.email + " a esta empresa."
              : "Revogar o convite de " + pending.email + "."}
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => void confirmAction()}>Confirmar</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setPending(null)}>Cancelar</Button>
          </div>
        </div>
      )}
    </section>
  )
}
