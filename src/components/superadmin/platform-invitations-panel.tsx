import { useEffect, useState, type FormEvent } from "react"
import { Check, Clock3, Copy, Link2, Loader2, RefreshCw, Search, Send, ShieldCheck, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  AuthApiError, platformInvitationClient,
  type AuthUser, type PlatformAdminRole, type PlatformInvitation,
  type PlatformInvitationList, type PlatformInvitationStatus,
} from "@/lib/auth-client"

const labels: Record<PlatformAdminRole,string> = {owner:"Proprietário",admin:"Administrador",viewer:"Leitura"}
const statuses: Record<PlatformInvitationStatus,string> = {pending:"Pendente",accepted:"Aceito",expired:"Expirado",revoked:"Revogado"}
const date = new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"})

export function PlatformInvitationsPanel({user,open,onOpenChange,onAccessRevoked,onChanged}:{
  user:AuthUser
  open:boolean
  onOpenChange:(value:boolean)=>void
  onAccessRevoked:()=>void
  onChanged:()=>void
}) {
  const [data,setData]=useState<PlatformInvitationList|null>(null)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [revision,setRevision]=useState(0)
  const [page,setPage]=useState(1)
  const [status,setStatus]=useState<PlatformInvitationStatus|'all'>("all")
  const [search,setSearch]=useState("")
  const [debounced,setDebounced]=useState("")
  const [email,setEmail]=useState("")
  const [phone,setPhone]=useState("")
  const [role,setRole]=useState<PlatformAdminRole>("admin")
  const [password,setPassword]=useState("")
  const [code,setCode]=useState("")
  const [link,setLink]=useState("")
  const [copied,setCopied]=useState(false)
  const [target,setTarget]=useState<PlatformInvitation|null>(null)

  useEffect(()=>{
    const id=window.setTimeout(()=>{setDebounced(search.trim());setPage(1)},300)
    return ()=>window.clearTimeout(id)
  },[search])
  useEffect(()=>{
    let live=true
    setLoading(true)
    setData(null)
    platformInvitationClient.list(page,status,debounced)
      .then(result=>{if(live){setData(result);setError("")}})
      .catch(reason=>{
        if(!live)return
        if(reason instanceof AuthApiError && reason.code==="UNAUTHENTICATED")onAccessRevoked()
        setError(reason instanceof Error?reason.message:"Não foi possível carregar convites.")
      })
      .finally(()=>{if(live)setLoading(false)})
    return ()=>{live=false}
  },[page,status,debounced,revision,onAccessRevoked])

  function clearSensitive(){
    setPassword("")
    setCode("")
  }
  function closeCreate(){
    if(busy)return
    onOpenChange(false)
    setError("")
    setEmail("")
    setPhone("")
    setRole("admin")
    setLink("")
    setCopied(false)
    clearSensitive()
  }
  function closeRevoke(){
    if(busy)return
    setTarget(null)
    setError("")
    clearSensitive()
  }
  function reissue(item:PlatformInvitation){
    setEmail(item.email)
    setRole(item.role)
    setPhone("")
    setLink("")
    setCopied(false)
    setError("")
    onOpenChange(true)
  }
  async function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy || link)return
    setBusy(true)
    setError("")
    try{
      const result=await platformInvitationClient.create(email.trim(),role,phone.trim(),password,code.trim()||undefined)
      // Browser fragment keeps the bearer token out of access logs.
      setLink(window.location.origin+"/#platform-invite="+result.invitation.token)
      setCopied(false)
      clearSensitive()
      setNotice("Convite criado. O link só aparece agora. Compartilhe diretamente com a pessoa certa.")
      setRevision(n=>n+1)
      onChanged()
    }catch(reason){
      setError(reason instanceof Error?reason.message:"Não foi possível criar o convite.")
    }finally{setBusy(false)}
  }
  async function copyLink(){
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setError("Cópia automática indisponível. Selecione o link no campo e copie manualmente.")
    }
  }
  async function revoke(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!target||busy)return
    setBusy(true)
    setError("")
    try{
      await platformInvitationClient.revoke(target.id,password,code.trim()||undefined)
      setNotice("Convite revogado. Seu link não poderá mais ser utilizado.")
      setTarget(null)
      clearSensitive()
      setRevision(n=>n+1)
      onChanged()
    }catch(reason){
      setError(reason instanceof Error?reason.message:"Não foi possível revogar o convite.")
    }finally{setBusy(false)}
  }

  return <section id="platform-invitations" aria-label="Convites administrativos" className="space-y-4" data-planora-platform-invitations data-planora-ios-group="invitations">
    <Card className="gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
      <div className="flex min-w-0 items-center justify-between gap-3 border-b border-border/70 px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">
            <Send className="size-4 text-primary" aria-hidden="true" /> Convites administrativos
            {data && <Badge variant="outline" className="font-normal">{data.pending} pendentes</Badge>}
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            Links de acesso com validade de 48 horas.
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label="Atualizar convites"
          title="Atualizar convites" disabled={loading || busy} onClick={()=>setRevision(n=>n+1)}>
          <RefreshCw className="size-4" aria-hidden="true"/>
        </Button>
      </div>
      {notice && <p className="mx-5 mt-4 flex items-start gap-2 rounded-lg border border-[#d4eadd] bg-[#f7fcf8] p-3 text-[11px] text-[#166b47]" role="status"><Check className="size-4 shrink-0"/>{notice}</p>}
      {error && !open && !target && <p role="alert" className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[11px] text-red-700">{error}</p>}
      <CardContent className="p-0">
        {((data?.total ?? 0) > 0 || search.trim() || status !== "all") && <div className="flex flex-col gap-2 border-b border-border/70 px-4 py-3 sm:flex-row sm:px-5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"/>
            <Input value={search} onChange={e=>setSearch(e.target.value)} aria-label="Buscar convite"
              placeholder="Buscar destinatário..." className="h-10 pl-9 text-[13px] sm:h-9" maxLength={80}/>
          </div>
          <Select value={status} onValueChange={value=>{setStatus(value as PlatformInvitationStatus|'all');setPage(1)}}>
            <SelectTrigger aria-label="Filtrar convites" className="h-10 w-full text-[12px] sm:h-9 sm:w-44"><SelectValue/></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os convites</SelectItem>
              <SelectItem value="pending">Pendentes</SelectItem>
              <SelectItem value="accepted">Aceitos</SelectItem>
              <SelectItem value="expired">Expirados</SelectItem>
              <SelectItem value="revoked">Revogados</SelectItem>
            </SelectContent>
          </Select>
        </div>}
        {loading && <div role="status" aria-label="Carregando convites" className="space-y-2 p-4 sm:p-5">
          <Skeleton className="h-10 w-full"/><Skeleton className="h-10 w-full"/>
        </div>}
        {data && !loading && (data.invitations.length === 0 ?
          <div className="flex flex-col items-center justify-center px-4 py-4 text-center sm:px-5 sm:py-9">
            <span className="hidden size-10 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground sm:flex" aria-hidden="true">
              <Send className="size-5"/>
            </span>
            <p className="text-[13px] font-medium sm:mt-3">
              {search || status !== "all" ? "Nenhum convite encontrado" : "Nenhum convite por enquanto"}
            </p>
            <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-muted-foreground">
              {search || status !== "all" ? "Tente outra busca ou altere o filtro." :
                "Use “Convidar administrador” para enviar o primeiro convite."}
            </p>
          </div> : <>
          <div className="divide-y divide-border/70 xl:hidden" data-invitations-mobile-list>
            {data.invitations.map(item => <article key={item.id} className="min-w-0 space-y-3 px-3 py-3 sm:px-5 sm:py-4">
              <div className="flex min-w-0 items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-all text-[13px] font-semibold">{item.email}</p>
                  {item.phone && <p className="mt-1 text-[12px] text-muted-foreground">WhatsApp {item.phone}</p>}
                </div>
                <Badge variant={item.status === "pending" ? "outline" : "muted"} className="shrink-0">{statuses[item.status]}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                <Badge variant="outline">{labels[item.role]}</Badge>
                <span>Até {date.format(new Date(item.expiresAt))}</span>
              </div>
              {(item.status !== "accepted") && <div className="flex flex-wrap gap-2 border-t border-border/60 pt-3">
                <Button variant="outline" size="sm" className="h-9 flex-1" onClick={()=>reissue(item)}>
                  Reemitir
                </Button>
                {item.status === "pending" && <Button variant="outline" size="sm" className="h-9 flex-1" disabled={busy}
                  aria-label={"Revogar convite de "+item.email} onClick={()=>{setError("");setTarget(item)}}>
                  Revogar
                </Button>}
              </div>}
            </article>)}
          </div>
          <div className="hidden xl:block">
            <Table>
              <TableHeader><TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead>Destinatário</TableHead>
                <TableHead>Cargo</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Validade</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {data.invitations.map(item=><TableRow key={item.id}>
                  <TableCell>
                    <p className="max-w-[280px] truncate text-[13px] font-medium">{item.email}</p>
                    {item.phone && <p className="mt-1 text-[12px] text-muted-foreground">WhatsApp {item.phone}</p>}
                  </TableCell>
                  <TableCell><Badge variant="outline">{labels[item.role]}</Badge></TableCell>
                  <TableCell><Badge variant={item.status==="pending"?"outline":"muted"}>{statuses[item.status]}</Badge></TableCell>
                  <TableCell className="text-[12px] text-muted-foreground">{date.format(new Date(item.expiresAt))}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {item.status!=="accepted" && <Button variant="ghost" size="sm" onClick={()=>reissue(item)}>Reemitir</Button>}
                      {item.status==="pending" && <Button variant="outline" size="sm" disabled={busy}
                        aria-label={"Revogar convite de "+item.email} onClick={()=>{setError("");setTarget(item)}}>
                        Revogar
                      </Button>}
                    </div>
                  </TableCell>
                </TableRow>)}
              </TableBody>
            </Table>
          </div>
        </>)}
        {data && data.total > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3 sm:px-5">
          <span className="text-[12px] text-muted-foreground">{data.total} convite(s) · Página {data.page} de {data.pages}</span>
          {data.pages > 1 && <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={data.page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Anterior</Button>
            <Button variant="outline" size="sm" disabled={data.page>=data.pages} onClick={()=>setPage(p=>p+1)}>Próxima</Button>
          </div>}
        </div>}
      </CardContent>
    </Card>

    <Dialog open={open} onOpenChange={value=>{if(!value)closeCreate()}}>
      <DialogContent className="max-h-[min(92dvh,800px)] w-[calc(100%-2rem)] max-w-[480px] gap-4 overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl sm:p-7"
        onEscapeKeyDown={event=>{if(busy)event.preventDefault()}}
        onPointerDownOutside={event=>{if(busy)event.preventDefault()}}>
        <div className="space-y-2">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[#eff9f1] text-[#16804f]"><Send className="size-5"/></span>
          <DialogTitle className="text-[17px] font-semibold tracking-tight">{link?"Convite pronto para compartilhar":"Convidar administrador"}</DialogTitle>
          <DialogDescription className="text-[12px] leading-relaxed">
            {link?"Envie o link apenas à pessoa indicada. Ele expira em 48 horas e não será mostrado novamente.":
            "Defina o cargo e, para uma conta nova, o WhatsApp que confirmará a identidade. Nenhum acesso é concedido até a aceitação."}
          </DialogDescription>
        </div>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-[11px] text-red-700">{error}</p>}
        {link ? <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-[#d4eadd] bg-[#f6fbf8] p-3 text-[#147849]">
            <ShieldCheck className="size-4 shrink-0"/>
            <p className="text-[12px] font-medium">Token gerado uma única vez. Não será recuperável depois.</p>
          </div>
          <Input aria-label="Link do convite administrativo" value={link} readOnly
            onFocus={e=>e.target.select()} className="text-[11px]"/>
          <Button type="button" size="sm" className="w-full bg-[#167a4e] text-white hover:bg-[#115f3d]"
            onClick={()=>void copyLink()}>{copied?<Check className="size-4"/>:<Copy className="size-4"/>}{copied?"Link copiado":"Copiar link"}</Button>
          <Button type="button" size="sm" variant="outline" className="w-full" onClick={closeCreate}>Concluir</Button>
        </div> : <form className="space-y-4" onSubmit={e=>void create(e)}>
          <Field className="gap-2">
            <FieldLabel htmlFor="platform-invite-email">E-mail da pessoa</FieldLabel>
            <Input id="platform-invite-email" type="email" required maxLength={254} disabled={busy}
              placeholder="pessoa@exemplo.com" value={email} onChange={e=>setEmail(e.target.value)} />
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor="platform-invite-role">Permissão</FieldLabel>
            <Select value={role} onValueChange={v=>setRole(v as PlatformAdminRole)} disabled={busy}>
              <SelectTrigger id="platform-invite-role" aria-label="Cargo do novo convite" className="w-full"><SelectValue/></SelectTrigger>
              <SelectContent>
                <SelectItem value="owner">Proprietário</SelectItem>
                <SelectItem value="admin">Administrador</SelectItem>
                <SelectItem value="viewer">Leitura</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor="platform-invite-phone">WhatsApp para verificação</FieldLabel>
            <Input id="platform-invite-phone" type="tel" autoComplete="off" disabled={busy}
              placeholder="+5516999999999" maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)}
              pattern="\+[1-9][0-9]{9,14}" title="Use o formato internacional, por exemplo +5516999999999"/>
            <FieldDescription className="text-[11px] leading-relaxed">
              Para contas novas, o código depende da integração oficial Meta. Contas existentes acessam com a própria senha.
            </FieldDescription>
          </Field>
          <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-[11px] text-muted-foreground">
            <Clock3 className="size-4 shrink-0"/> Prazo de 48 horas · uso único · MFA obrigatório na produção.
          </div>
          <div className="space-y-4 border-t border-border/70 pt-4">
            <FieldLabel htmlFor="platform-invite-owner-password">Confirme sua senha de proprietário</FieldLabel>
            <Input id="platform-invite-owner-password" type="password" required autoComplete="current-password"
              disabled={busy} maxLength={1024} value={password} onChange={e=>setPassword(e.target.value)}/>
            {user.mfaEnabled && <>
              <FieldLabel htmlFor="platform-invite-owner-mfa">Código do autenticador</FieldLabel>
              <Input id="platform-invite-owner-mfa" required disabled={busy} autoComplete="one-time-code"
                maxLength={32} value={code} onChange={e=>setCode(e.target.value)} placeholder="MFA ou recuperação"/>
            </>}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-border/70 pt-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={closeCreate} disabled={busy}>Cancelar</Button>
            <Button type="submit" disabled={busy||!email.trim()||!password||(user.mfaEnabled&&!code.trim())}>
              {busy?<Loader2 className="size-4 animate-spin"/>:<Link2 className="size-4"/>} Criar convite
            </Button>
          </div>
        </form>}
      </DialogContent>
    </Dialog>

    <Dialog open={target!==null} onOpenChange={value=>{if(!value)closeRevoke()}}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-[480px] gap-4 overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl sm:p-7"
        onEscapeKeyDown={event=>{if(busy)event.preventDefault()}}
        onPointerDownOutside={event=>{if(busy)event.preventDefault()}}>
        <div className="space-y-2">
          <DialogTitle className="text-[17px] font-semibold tracking-tight">Revogar convite?</DialogTitle>
          <DialogDescription className="text-[12px] leading-relaxed">O link de {target?.email} deixará de funcionar imediatamente. A conta da pessoa não será excluída.</DialogDescription>
        </div>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-[11px] text-red-700">{error}</p>}
        <form onSubmit={e=>void revoke(e)} className="space-y-3">
          <FieldLabel htmlFor="platform-invite-revoke-password">Confirme sua senha</FieldLabel>
          <Input id="platform-invite-revoke-password" type="password" autoComplete="current-password"
            value={password} required disabled={busy} onChange={e=>setPassword(e.target.value)}/>
          {user.mfaEnabled && <>
            <FieldLabel htmlFor="platform-invite-revoke-mfa">Autenticador</FieldLabel>
            <Input id="platform-invite-revoke-mfa" required autoComplete="one-time-code" disabled={busy}
              value={code} onChange={e=>setCode(e.target.value)}/>
          </>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={closeRevoke}>Cancelar</Button>
            <Button type="submit" variant="destructive" disabled={busy||!password||(user.mfaEnabled&&!code.trim())}>
              {busy?<Loader2 className="size-3.5 animate-spin"/>:<X className="size-3.5"/>} Revogar convite
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </section>
}

