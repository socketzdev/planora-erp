import { useCallback, useEffect, useRef, useState } from "react"
import {
  Archive, Bell, Building2, Check, CheckCheck, ChevronLeft, ChevronRight,
  CircleAlert, CreditCard, Inbox, Loader2, RotateCcw, ShieldCheck, UsersRound,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  notificationClient,
  type AuthUser, type NotificationCategory, type NotificationFilter,
  type NotificationList, type NotificationPreferences, type PlatformNotification,
} from "@/lib/auth-client"
import type { Section } from "@/components/app-shell"

type View = NotificationFilter | "preferences"
const timeFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })
const categories: Record<NotificationCategory, { label: string; Icon: typeof Bell }> = {
  companies: { label: "Empresas", Icon: Building2 },
  team: { label: "Equipe", Icon: UsersRound },
  billing: { label: "Financeiro", Icon: CreditCard },
  security: { label: "Segurança", Icon: ShieldCheck },
}
const mutableCategories = ["companies", "team", "billing"] as const

function destinationFor(href: string | null): Section | null {
  if (!href || !href.startsWith("/superadmin")) return null
  if (href.startsWith("/superadmin/companies")) return "companies"
  if (href.startsWith("/superadmin/team")) return "team"
  if (href.startsWith("/superadmin/security")) return "security"
  if (href.startsWith("/superadmin/financeiro")) return "billing"
  return "overview"
}

export function NotificationCenter({ user, onNavigate, onOpenCompany }: {
  user: AuthUser
  onNavigate: (section: Section) => void
  onOpenCompany?: (companyId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>("all")
  const [category, setCategory] = useState<NotificationCategory | "all">("all")
  const [page, setPage] = useState(1)
  const [unread, setUnread] = useState(0)
  const [list, setList] = useState<NotificationList | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null)
  const [preferencesBusy, setPreferencesBusy] = useState(false)
  const requestId = useRef(0)
  const unreadOrder = useRef({ issued: 0, applied: 0 })

  const applyUnread = useCallback((sequence: number, count: number) => {
    if (sequence <= unreadOrder.current.applied) return
    unreadOrder.current.applied = sequence
    setUnread(count)
  }, [])

  const refreshCount = useCallback(async () => {
    const sequence = ++unreadOrder.current.issued
    try {
      const result = await notificationClient.count()
      applyUnread(sequence, result.unread)
    } catch {
      // A transient network error must not invent an unread count or log private data.
    }
  }, [applyUnread])

  const refreshList = useCallback(async (quiet = false) => {
    if (!open || view === "preferences") return
    const id = ++requestId.current
    const sequence = ++unreadOrder.current.issued
    if (!quiet) { setLoading(true); setError("") }
    try {
      const data = await notificationClient.list(view, category, page)
      if (id !== requestId.current) return
      setList(data)
      applyUnread(sequence, data.unread)
      if (data.page !== page) setPage(data.page)
      setError("")
    } catch (reason) {
      if (id !== requestId.current) return
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar as notificações.")
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [open, view, category, page, applyUnread])

  useEffect(() => {
    const order = unreadOrder.current
    void refreshCount()
    const refresh = () => { if (document.visibilityState === "visible") void refreshCount() }
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      order.applied = order.issued
      window.clearInterval(timer)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [refreshCount, user.id])

  useEffect(() => {
    if (!open) return
    if (view === "preferences") {
      let active = true
      notificationClient.preferences().then(result => {
        if (active) { setPreferences(result.preferences); setError("") }
      }).catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : "Não foi possível carregar preferências.")
      })
      return () => { active = false }
    }
    setList(null)
    void refreshList()
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshList(true)
    }, 30_000)
    return () => { window.clearInterval(timer); requestId.current += 1 }
  }, [open, view, category, page, refreshList])

  async function changeNotification(item: PlatformNotification, action: "read" | "archive" | "restore") {
    if (saving) return
    setSaving(true)
    setError("")
    try {
      const result = await notificationClient.update(item.id, action)
      applyUnread(++unreadOrder.current.issued, result.unread)
      await refreshList(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar a notificação.")
    } finally { setSaving(false) }
  }

  async function applyBulk(action: "read_all" | "archive_read") {
    if (saving) return
    setSaving(true)
    setError("")
    try {
      const result = await notificationClient.bulk(action)
      applyUnread(++unreadOrder.current.issued, result.unread)
      await refreshList(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar as notificações.")
    } finally { setSaving(false) }
  }

  async function changePreference(key: typeof mutableCategories[number], checked: boolean) {
    if (!preferences || preferencesBusy) return
    setPreferencesBusy(true)
    setError("")
    try {
      const result = await notificationClient.savePreferences({
        companies: key === "companies" ? checked : preferences.companies,
        team: key === "team" ? checked : preferences.team,
        billing: key === "billing" ? checked : preferences.billing,
      })
      setPreferences(result.preferences)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar as preferências.")
    } finally { setPreferencesBusy(false) }
  }

  async function openNotification(item: PlatformNotification) {
    if (saving) return
    if (!item.readAt) await changeNotification(item, "read")
    const company = /^\/superadmin\/companies\/([a-f0-9-]{36})$/i.exec(item.href ?? "")
    if (company && onOpenCompany) {
      setOpen(false)
      onOpenCompany(company[1])
      return
    }
    const target = destinationFor(item.href)
    if (target) {
      setOpen(false)
      onNavigate(target)
    }
  }

  function changeView(next: string) {
    setView(next as View)
    setPage(1)
    setError("")
  }

  async function retryError() {
    setError("")
    if (view === "preferences") {
      try {
        const result = await notificationClient.preferences()
        setPreferences(result.preferences)
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Não foi possível carregar preferências.")
      }
      return
    }
    await refreshList()
  }

  const unreadLabel = unread > 99 ? "99+" : String(unread)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon-sm" className="relative shrink-0 shadow-none max-md:size-11 max-md:rounded-full max-md:border-[#e7e7ec] max-md:bg-white/90 max-md:hover:bg-white"
          aria-label={unread ? `Notificações, ${unread} não lidas` : "Notificações"}
          title="Notificações" data-planora-notification-bell>
          <Bell className="size-4" aria-hidden="true" />
          {unread > 0 && <span className="absolute -right-1.5 -top-1.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-none text-primary-foreground max-md:ring-2 max-md:ring-[#f5f5f7]" aria-hidden="true">
            {unreadLabel}
          </span>}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full max-w-none gap-0 overflow-hidden p-0 sm:w-[440px] sm:max-w-[440px] max-md:bg-[#f5f5f7] max-md:pt-[env(safe-area-inset-top)]"
        data-planora-notifications>
        <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-5 pr-12">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden="true">
              <Bell className="size-4"/>
            </span>
            <div className="min-w-0">
              <SheetTitle className="flex items-center gap-2 text-[17px] tracking-tight max-md:min-w-0 max-md:flex-wrap">
                Notificações
                {unread > 0 && <Badge variant="secondary" className="text-[11px]">{unreadLabel} não lidas</Badge>}
              </SheetTitle>
              <SheetDescription className="text-[12px]">
                Atividades reais da plataforma, apenas para sua conta.
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <Tabs value={view} onValueChange={changeView} className="flex min-h-0 flex-1 flex-col gap-0">
          <TabsList className="mx-4 mt-4 grid h-9 w-[calc(100%-2rem)] shrink-0 grid-cols-4">
            <TabsTrigger value="all" className="min-w-0 px-1.5 text-[11px]">Todas</TabsTrigger>
            <TabsTrigger value="unread" className="min-w-0 px-1.5 text-[11px]">Não lidas</TabsTrigger>
            <TabsTrigger value="archived" className="min-w-0 px-1.5 text-[11px]">Arquivadas</TabsTrigger>
            <TabsTrigger value="preferences" className="min-w-0 px-1.5 text-[11px]">Ajustes</TabsTrigger>
          </TabsList>

          <TabsContent value={view} className="mt-3 flex min-h-0 flex-1 flex-col">
            {view === "preferences" ? (
              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-6">
                <div className="pt-1">
                  <h3 className="text-sm font-semibold">Preferências de avisos</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Escolha quais eventos futuros aparecem na sua caixa de entrada.
                  </p>
                </div>
                {preferences ? <>
                  {mutableCategories.map(key => {
                    const { Icon, label } = categories[key]
                    return <div key={key} className="flex items-center justify-between gap-4 rounded-xl border border-border/80 p-4">
                      <div className="flex min-w-0 items-center gap-3">
                        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true"/>
                        <label htmlFor={"notif-pref-"+key} className="cursor-pointer text-[13px] font-medium">{label}</label>
                      </div>
                      <Switch id={"notif-pref-"+key} checked={preferences[key]} disabled={preferencesBusy}
                        onCheckedChange={checked => void changePreference(key, checked)}
                        aria-label={"Receber notificações de "+label.toLowerCase()}/>
                    </div>
                  })}
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/30 p-4">
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true"/>
                      <div>
                        <p className="text-[13px] font-medium">Segurança</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">Avisos essenciais não podem ser desativados.</p>
                      </div>
                    </div>
                    <Switch checked disabled aria-label="Notificações de segurança obrigatórias"/>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Alterações nas preferências não apagam notificações já recebidas.
                  </p>
                </> : <Skeleton className="h-40 w-full"/>}
              </div>
            ) : <>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 pb-3">
                <Select value={category} onValueChange={value => {setCategory(value as NotificationCategory|"all");setPage(1)}}>
                  <SelectTrigger className="h-8 w-[146px]" aria-label="Filtrar categoria"><SelectValue/></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas categorias</SelectItem>
                    <SelectItem value="companies">Empresas</SelectItem>
                    <SelectItem value="team">Equipe</SelectItem>
                    <SelectItem value="billing">Financeiro</SelectItem>
                    <SelectItem value="security">Segurança</SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-1.5">
                  {view !== "archived" && <Button variant="ghost" size="sm" disabled={saving || loading || unread === 0}
                    className="h-8 px-2 text-[11px]" onClick={() => void applyBulk("read_all")}>
                    <CheckCheck className="size-3.5" aria-hidden="true"/> Ler todas
                  </Button>}
                  {view === "all" && <Button variant="ghost" size="sm" disabled={saving || loading}
                    className="h-8 px-2 text-[11px]" onClick={() => void applyBulk("archive_read")}>
                    <Archive className="size-3.5" aria-hidden="true"/> Arquivar lidas
                  </Button>}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-label="Lista de notificações">
                {loading && !list ? <div className="flex flex-col gap-3 p-4">
                  <Skeleton className="h-20 w-full"/><Skeleton className="h-20 w-full"/><Skeleton className="h-20 w-full"/>
                </div> : !loading && list && list.notifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                    <span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground" aria-hidden="true">
                      <Inbox className="size-5"/>
                    </span>
                    <p className="mt-3 text-[13px] font-semibold">
                      {view === "unread" ? "Nenhuma notificação não lida" : view === "archived" ? "Nada arquivado" : "Nenhuma notificação por enquanto"}
                    </p>
                    <p className="mt-1 max-w-xs text-[12px] text-muted-foreground">
                      Os eventos da plataforma aparecem aqui quando acontecerem.
                    </p>
                  </div>
                ) : <div className="divide-y divide-border/60">
                  {list?.notifications.map(item => {
                    const { Icon, label } = categories[item.category]
                    return <article key={item.id} data-notification-unread={!item.readAt} className={"flex items-start gap-2.5 px-4 py-4 transition-colors " +
                      (!item.readAt ? "bg-primary/[0.035]" : "bg-background")}>
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/70 text-muted-foreground" aria-hidden="true">
                        <Icon className="size-4"/>
                      </span>
                      <button type="button" className="min-w-0 flex-1 cursor-pointer text-left outline-none focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => void openNotification(item)}>
                        <span className="flex items-center gap-1.5">
                          {!item.readAt && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true"/>}
                          <span className="text-[12px] font-semibold leading-5 text-foreground">{item.title}</span>
                        </span>
                        <span className="mt-1 block text-[12px] leading-relaxed text-muted-foreground">{item.body}</span>
                        <span className="mt-2 block text-[11px] text-muted-foreground">
                          {label} · {timeFormatter.format(new Date(item.createdAt))}
                        </span>
                      </button>
                      <div className="flex shrink-0 flex-col items-center gap-1">
                        {!item.readAt && <Button type="button" size="icon-xs" variant="ghost" disabled={saving}
                          aria-label={"Marcar como lida: "+item.title}
                          title="Marcar como lida" onClick={() => void changeNotification(item,"read")}>
                          <Check className="size-3.5"/>
                        </Button>}
                        <Button type="button" size="icon-xs" variant="ghost" disabled={saving}
                          aria-label={(item.archivedAt ? "Restaurar: " : "Arquivar: ")+item.title}
                          title={item.archivedAt ? "Restaurar" : "Arquivar"}
                          onClick={() => void changeNotification(item,item.archivedAt ? "restore" : "archive")}>
                          {item.archivedAt ? <RotateCcw className="size-3.5"/> : <Archive className="size-3.5"/>}
                        </Button>
                      </div>
                    </article>
                  })}
                </div>}
              </div>
              {list && list.total > 0 && <div className="flex shrink-0 items-center justify-between border-t border-border/70 px-4 py-3 text-[11px] text-muted-foreground">
                <span>{list.total} aviso(s) · Página {list.page} de {list.pages}</span>
                <div className="flex gap-2">
                  <Button size="icon-xs" variant="outline" disabled={loading || page <= 1}
                    aria-label="Página anterior" onClick={() => setPage(value => Math.max(1,value-1))}>
                    <ChevronLeft className="size-3.5"/>
                  </Button>
                  <Button size="icon-xs" variant="outline" disabled={loading || page >= list.pages}
                    aria-label="Próxima página" onClick={() => setPage(value => value+1)}>
                    <ChevronRight className="size-3.5"/>
                  </Button>
                </div>
              </div>}
            </>}
          </TabsContent>
        </Tabs>

        {error && <div className="flex shrink-0 items-center gap-2 border-t border-destructive/20 bg-destructive/5 px-4 py-3 text-[12px] text-destructive" role="alert">
          <CircleAlert className="size-4 shrink-0" aria-hidden="true"/>
          <span className="min-w-0 flex-1">{error}</span>
          <Button variant="outline" size="sm" className="h-8" onClick={() => void retryError()}>Tentar novamente</Button>
        </div>}
        <Separator/>
        <div className="flex shrink-0 items-center justify-between px-4 py-2 text-[11px] text-muted-foreground">
          <span>Dados privados do Superadmin</span>
          {saving || preferencesBusy ? <Loader2 className="size-3.5 animate-spin" aria-label="Salvando"/> : <ShieldCheck className="size-3.5" aria-hidden="true"/>}
        </div>
      </SheetContent>
    </Sheet>
  )
}

