import { useEffect, useState } from "react"
import { ArrowRight, Building2, KeyRound, Loader2, LogOut, ShieldCheck, UsersRound } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { adminClient, tenantClient, type AuthUser, type TenantCompany, type WorkspaceStatus } from "@/lib/auth-client"
import { ROLE_LABELS, TeamManagement } from "./team-management"
import { SecurityPage } from "@/components/superadmin/security-page"
import { FoodWorkspace } from "@/components/food/food-workspace"

type Props = { user: AuthUser; onLogout: () => Promise<void>; busy: boolean; onSessionExpired: () => void; adminCompanyId?: string; onReturnToSuperadmin?: () => void }

export function TenantWorkspace({user,onLogout,busy,onSessionExpired,adminCompanyId,onReturnToSuperadmin}:Props) {
  const [companies,setCompanies] = useState<TenantCompany[]>([])
  const [selected,setSelected] = useState("")
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState("")
  const [refresh,setRefresh] = useState(0)
  const [showSecurity,setShowSecurity] = useState(false)
  const [foodOpen,setFoodOpen] = useState(true)
  const [workspace,setWorkspace] = useState<WorkspaceStatus | null>(null)
  const [workspaceError,setWorkspaceError] = useState("")

  useEffect(() => {
    let active = true
    setLoading(true)
    if (adminCompanyId) {
      // Explicit platform inspection reuses the normal owner's landing flow.
      // Only the list of companies and workspace metadata come from Admin API.
      // Food operations stay in the same FoodWorkspace/foodClient used by owners.
      setCompanies([])
      setSelected("")
      setWorkspace(null)
      setWorkspaceError("")
      adminClient.companyDetails(adminCompanyId).then(({details}) => {
        if (!active) return
        if (details.company.id !== adminCompanyId ||
            details.isolation.workspace.companyId !== adminCompanyId)
          throw new Error("A empresa retornada não corresponde ao acesso solicitado.")
        if (details.company.status !== "active")
          throw new Error("Esta empresa está desativada.")
        const company: TenantCompany = {
          id: details.company.id, name: details.company.name,
          setupStatus: details.company.setupStatus, permission: "owner", role: "owner",
        }
        setCompanies([company])
        setSelected(company.id)
        setWorkspace(details.isolation.workspace)
        setError("")
      }).catch(reason => {
        if (!active) return
        setCompanies([])
        setSelected("")
        setWorkspace(null)
        if ((reason as {code?:string})?.code === "UNAUTHENTICATED") onSessionExpired()
        else setError(reason instanceof Error ? reason.message : "Não foi possível consultar a empresa.")
      }).finally(() => { if(active) setLoading(false) })
      return () => { active = false }
    }
    tenantClient.companies().then(result => {
      if (!active) return
      setCompanies(result.companies)
      setSelected(previous => result.companies.some(company => company.id === previous)
        ? previous : (result.companies[0]?.id ?? ""))
      setError("")
    }).catch(reason => {
      if (!active) return
      setCompanies([])
      setSelected("")
      setWorkspace(null) // Revalidation failure must not leave a stale tenant visible.
      if ((reason as {code?:string})?.code === "UNAUTHENTICATED") onSessionExpired()
      else setError(reason instanceof Error ? reason.message : "Não foi possível carregar suas empresas.")
    }).finally(() => { if(active) setLoading(false) })
    return () => { active = false }
  },[adminCompanyId,refresh,onSessionExpired])

  useEffect(() => {
    if (adminCompanyId) return
    let live = true
    setWorkspace(null)
    setWorkspaceError("")
    if (!selected || loading) return
    tenantClient.workspace(selected).then(result => {
      if (live) setWorkspace(result.workspace)
    }).catch(reason => {
      if (!live) return
      if ((reason as { code?: string })?.code === "UNAUTHENTICATED") onSessionExpired()
      else setWorkspaceError(reason instanceof Error ? reason.message : "Não foi possível consultar o ambiente.")
    })
    return () => { live = false }
  },[adminCompanyId,selected,loading,refresh,onSessionExpired])

  const company = companies.find(item => item.id === selected) ?? null
  if (foodOpen && company && workspace?.companyId === company.id && workspace.status === "ready" &&
      ["owner","manager","waiter","cashier","courier"].includes(company.role)) {
    return <FoodWorkspace key={company.id} company={company} companies={companies} user={user}
      onSelect={value=>{setSelected(value);setFoodOpen(true)}}
      onAccount={()=>setFoodOpen(false)} onLogout={onLogout}
      teamScope={adminCompanyId?"admin":"tenant"}
      canOperate={!adminCompanyId||user.platformRole==="owner"||user.platformRole==="admin"}/>
  }
  return (
    <div data-planora-ios-tenant="true" className="min-h-svh bg-white text-foreground max-md:bg-[#f5f5f7]">
      <header className="border-b border-border/80 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-[#eaf8ee] text-[#15804a]"><Building2 className="size-4" /></div>
            <div><p className="text-[15px] font-semibold tracking-tight">Planora</p>
              <p className="text-[11px] text-muted-foreground">Minha empresa</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {adminCompanyId&&onReturnToSuperadmin&&<Button size="sm" variant="outline" onClick={onReturnToSuperadmin}><ArrowRight className="size-3.5 rotate-180"/> Voltar ao Superadmin</Button>}
            <Button size="sm" variant={showSecurity ? "secondary" : "outline"} onClick={() => setShowSecurity(value => !value)}>
              <KeyRound className="size-3.5" /> Minha segurança
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void onLogout()}>
              <LogOut className="size-3.5" /> Sair
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 md:py-10">
        <div className="space-y-1">
          <p className="text-[11px] font-medium uppercase tracking-[.12em] text-[#16804f]">Acesso corporativo</p>
          <h1 className="text-2xl font-semibold tracking-tight">Suas empresas</h1>
          <p className="text-[13px] text-muted-foreground">Olá, {user.email}. Aqui você pode consultar seu acesso e gerenciar a equipe quando autorizado.</p>
        </div>
        {showSecurity && (
          <div className="rounded-2xl border border-border/80 bg-white p-4 sm:p-6">
            <SecurityPage onAccessRevoked={onSessionExpired} refreshKey={refresh} />
          </div>
        )}
        {error && <Card className="border-red-200"><CardContent className="space-y-3">
          <p role="alert" className="text-[12px] text-destructive">{error}</p>
          <Button size="sm" variant="outline" onClick={() => setRefresh(value => value + 1)}>Tentar novamente</Button>
        </CardContent></Card>}
        {loading ? <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando seus acessos...
        </div> : companies.length === 0 ? (
          <Card className="rounded-2xl border-border/80 shadow-none">
            <CardHeader><ShieldCheck className="mb-2 size-7 text-[#15804a]" />
              <CardTitle>Sem empresas vinculadas</CardTitle>
              <CardDescription>Peça ao responsável para enviar um convite de acesso. Nenhuma empresa é atribuída automaticamente.</CardDescription>
            </CardHeader>
          </Card>
        ) : <>
          <Card className="rounded-2xl border-border/80 shadow-none">
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1">
                  <label htmlFor="tenant-select" className="text-[12px] font-semibold">Empresa ativa</label>
                  <Select value={selected} onValueChange={setSelected}>
                    <SelectTrigger id="tenant-select" aria-label="Selecionar minha empresa" className="w-[min(100%,340px)]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {companies.map(item => <SelectItem value={item.id} key={item.id}>{item.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Badge variant="success"><ShieldCheck className="size-3.5" /> Acesso verificado no servidor</Badge>
              </div>
              {company && <>
                <div className="rounded-xl border border-[#deeee2] bg-[#fbfefc] p-4">
                  <p className="font-semibold">{company.name}</p>
                  <p className="mt-1 text-[12px] text-muted-foreground">Seu cargo: <strong className="text-foreground">{ROLE_LABELS[company.role]}</strong></p>
                  {workspaceError && <p role="alert" className="mt-2 text-[11px] text-destructive">{workspaceError}</p>}
                  {!workspace && !workspaceError && <p role="status" className="mt-2 text-[11px] text-muted-foreground">Verificando estrutura do ambiente...</p>}
                  {workspace && <p className="mt-2 text-[11px] text-muted-foreground">
                    {workspace.status === "ready"
                      ? "Ambiente preparado. O painel Food mostra os recursos disponíveis para seu cargo e sua licença."
                      : "O ambiente desta empresa ainda não foi preparado. Solicite ao Superadmin que conclua o provisionamento."}
                  </p>}
                </div>
              </>}
            </CardContent>
          </Card>
          {company && workspace?.status==="ready" && ["owner","manager","waiter","cashier","courier"].includes(company.role) &&
            <Button onClick={()=>setFoodOpen(true)} className="w-full sm:w-fit">Abrir Planora Food <ArrowRight className="size-4"/></Button>}
          {company && ['owner','manager'].includes(company.role) ? (
            <Card className="rounded-2xl border-border/80 shadow-none">
              <CardContent className="p-5 sm:p-6">
                <TeamManagement key={company.id} companyId={company.id} scope={adminCompanyId?"admin":"tenant"}
                  actorRole={adminCompanyId&&user.platformRole==="viewer"?"viewer":company.role}
                  currentUserId={user.id} onAccessRevoked={onSessionExpired} />
              </CardContent>
            </Card>
          ) : (
            <Card className="rounded-2xl border-border/80 shadow-none">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base"><UsersRound className="size-4 text-[#16804f]" /> Equipe</CardTitle>
                <CardDescription>Seu cargo não permite administrar pessoas.</CardDescription>
              </CardHeader>
            </Card>
          )}
        </>}
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <ArrowRight className="size-3.5" /> Acesso seguro por empresa. Nenhum dado de outro restaurante fica disponível neste espaço.
        </p>
      </main>
    </div>
  )
}
