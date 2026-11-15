import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import {
  ArrowRight, ArrowUpRight, BarChart3, Building2, CalendarDays, Check,
  ChevronDown, CircleHelp, CreditCard, LayoutDashboard, LogOut, Menu,
  Plus, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal,
  Sparkles, Store, UsersRound, X, type LucideIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { adminClient, AuthApiError, type AdminOverview, type AuthUser } from "@/lib/auth-client"
import { cn } from "@/lib/utils"
import "./dashboard.css"

type DashboardProps = {
  user: AuthUser
  onLogout: () => Promise<void>
  onSessionExpired: () => void
  busy: boolean
  logoutError: string
}

type NavItem = { label: string; icon: LucideIcon; key: string; enabled: boolean }
const navigation: Array<{ title: string; items: NavItem[] }> = [
  { title: "PRINCIPAL", items: [
    { label: "Visão geral", icon: LayoutDashboard, key: "overview", enabled: true },
    { label: "Empresas", icon: Building2, key: "companies", enabled: true },
  ] },
  { title: "GESTÃO", items: [
    { label: "Financeiro", icon: CreditCard, key: "finance", enabled: false },
    { label: "Relatórios", icon: BarChart3, key: "reports", enabled: false },
  ] },
  { title: "SISTEMA", items: [
    { label: "Configurações", icon: Settings2, key: "settings", enabled: false },
    { label: "Ajuda e suporte", icon: CircleHelp, key: "help", enabled: false },
  ] },
]

const numberFormat = new Intl.NumberFormat("pt-BR")
const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" })

function friendlyName(email: string) {
  const first = email.split("@")[0].split(/[._-]/)[0] || "Admin"
  return first.charAt(0).toLocaleUpperCase("pt-BR") + first.slice(1)
}

function greeting() {
  const hour = new Date().getHours()
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"
}

function MetricCard({
  title, description, value, icon: Icon, featured, onDetails,
}: {
  title: string; description: string; value: string; icon: LucideIcon
  featured?: boolean; onDetails: () => void
}) {
  return (
    <Card className={cn("metric-card gap-0 overflow-hidden py-0 shadow-none", featured && "metric-featured")}>
      <div className="metric-card-inner">
        <div className="metric-heading">
          <div className="metric-icon"><Icon size={20} strokeWidth={1.8} /></div>
          <div className="metric-labels">
            <p className="metric-title">{title}</p>
            <p className="metric-subtitle">{description}</p>
          </div>
          <ArrowUpRight className="metric-top-arrow" size={17} />
        </div>
        <div className="metric-value">{value}</div>
      </div>
      <button type="button" className="metric-footer" onClick={onDetails}>
        <span>{featured ? "Ver todas as empresas" : "Explorar dados"}</span>
        <ArrowRight size={17} />
      </button>
    </Card>
  )
}

function NewCompanyDialog({
  open, onOpenChange, onCreated,
}: {
  open: boolean; onOpenChange: (open: boolean) => void; onCreated: (name: string) => void
}) {
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError("")
    try {
      const created = await adminClient.createCompany(name.trim(), phone.trim())
      onCreated(created.company.name)
      setName("")
      setPhone("")
      onOpenChange(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível cadastrar a empresa.")
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={value => { if (!pending) { onOpenChange(value); setError("") } }}>
      <DialogContent>
        <div className="create-dialog-icon"><Building2 size={22} /></div>
        <div className="space-y-2">
          <DialogTitle className="text-[22px] font-semibold tracking-[-0.045em]">Criar empresa</DialogTitle>
          <DialogDescription className="text-sm leading-6">
            Adicione um novo negócio à Planora. Somente as informações essenciais.
          </DialogDescription>
        </div>
        <form onSubmit={submit} className="grid gap-5">
          <div className="grid gap-2">
            <label htmlFor="company-name" className="text-sm font-medium">Nome da empresa <span className="text-destructive">*</span></label>
            <Input id="company-name" autoFocus minLength={3} maxLength={100} required
              placeholder="Ex.: Bella Pizza" value={name} disabled={pending}
              onChange={event => setName(event.target.value)} className="h-11 rounded-xl" />
          </div>
          <div className="grid gap-2">
            <label htmlFor="company-phone" className="text-sm font-medium">Telefone <span className="text-muted-foreground font-normal">(opcional)</span></label>
            <Input id="company-phone" inputMode="tel" autoComplete="tel" maxLength={25}
              placeholder="(17) 99999-9999" value={phone} disabled={pending}
              onChange={event => setPhone(event.target.value)} className="h-11 rounded-xl" />
          </div>
          <div className="dialog-platform">
            <div className="dialog-platform-icon"><Store size={19} /></div>
            <div className="min-w-0 flex-1">
              <strong className="block text-sm">Planora Food</strong>
              <span className="text-xs text-muted-foreground">Plataforma selecionada</span>
            </div>
            <Check size={17} className="text-[#087950]" />
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            Este passo cria o registro da empresa. A configuração operacional completa do Food será adicionada em outra etapa.
          </p>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)} className="h-10 rounded-xl">Cancelar</Button>
            <Button type="submit" disabled={pending} className="h-10 rounded-xl bg-[#08784e] text-white hover:bg-[#06633f]">
              <Plus size={16} /> {pending ? "Criando..." : "Criar empresa"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function SuperadminDashboard({ user, onLogout, onSessionExpired, busy, logoutError }: DashboardProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [revision, setRevision] = useState(0)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [navSearch, setNavSearch] = useState("")
  const [activeNav, setActiveNav] = useState("overview")
  const [createOpen, setCreateOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const [period, setPeriod] = useState(7)
  const [highlightedMonth, setHighlightedMonth] = useState<string | null>(null)
  const [tableSearch, setTableSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [showAll, setShowAll] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    adminClient.overview().then(data => {
      if (live) { setOverview(data); setLoadError("") }
    }).catch(reason => {
      if (!live) return
      if (reason instanceof AuthApiError && reason.code === "UNAUTHENTICATED") {
        onSessionExpired()
      } else {
        setLoadError(reason instanceof Error ? reason.message : "Não foi possível carregar o painel.")
      }
    }).finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [revision, onSessionExpired])

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setSidebarOpen(true)
        searchRef.current?.focus()
      }
      if (event.key === "Escape") setSidebarOpen(false)
    }
    document.addEventListener("keydown", handleShortcut)
    return () => document.removeEventListener("keydown", handleShortcut)
  }, [])

  const name = friendlyName(user.email)
  const initials = name.slice(0, 2).toLocaleUpperCase("pt-BR")
  const visibleTrend = overview?.trend.slice(-period) ?? []
  const maxTrend = Math.max(1, ...visibleTrend.map(item => item.total))
  const selectedMonth = visibleTrend.find(item => item.month === highlightedMonth)?.month ??
    visibleTrend[visibleTrend.length - 1]?.month
  const companies = useMemo(() => {
    const text = tableSearch.trim().toLocaleLowerCase("pt-BR")
    return (overview?.companies ?? []).filter(company =>
      (statusFilter === "all" || company.status === statusFilter) &&
      (!text || company.name.toLocaleLowerCase("pt-BR").includes(text) ||
        company.phone.includes(text))
    )
  }, [overview, tableSearch, statusFilter])

  function jumpTo(section: "overview" | "companies" | "trends") {
    setSidebarOpen(false)
    setActiveNav(section === "companies" ? "companies" : "overview")
    if (section === "overview") window.scrollTo({ top: 0, behavior: "smooth" })
    else document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  function refresh() {
    setLoading(true)
    setRevision(value => value + 1)
  }

  function created(name: string) {
    setNotice("Empresa “" + name + "” cadastrada com sucesso.")
    refresh()
    jumpTo("companies")
  }

  const total = overview?.summary.totalCompanies ?? 0
  const active = overview?.summary.activeCompanies ?? 0
  const inactive = overview?.summary.inactiveCompanies ?? 0
  const count = (value: number) => loading && !overview ? "..." : numberFormat.format(value)

  return (
    <div className="admin-viewport">
      {sidebarOpen && <button className="mobile-scrim" aria-label="Fechar menu" onClick={() => setSidebarOpen(false)} />}
      <div className="admin-window">
        <aside className={cn("admin-sidebar", sidebarOpen && "is-open")} aria-label="Menu principal">
          <div className="sidebar-brand">
            <div className="brand-mark" aria-hidden="true"><span /><span /></div>
            <span className="brand-wordmark">Planora<span className="brand-dot">.</span></span>
            <button className="sidebar-close" type="button" aria-label="Fechar menu" onClick={() => setSidebarOpen(false)}><X size={19} /></button>
          </div>
          <div className="sidebar-search-wrap">
            <Search size={17} className="sidebar-search-icon" />
            <Input ref={searchRef} value={navSearch} onChange={event => setNavSearch(event.target.value)}
              placeholder="Pesquisar" aria-label="Pesquisar no menu" className="sidebar-search h-10" />
            <kbd>⌘ K</kbd>
          </div>
          <nav className="sidebar-nav">
            {navigation.map(group => {
              const items = group.items.filter(item => item.label.toLocaleLowerCase("pt-BR").includes(navSearch.toLocaleLowerCase("pt-BR")))
              if (!items.length) return null
              return (
                <div className="nav-section" key={group.title}>
                  <p className="nav-section-title">{group.title}</p>
                  {items.map(item => {
                    const Icon = item.icon
                    return (
                      <button type="button" key={item.key}
                        className={cn("nav-link", activeNav === item.key && "is-active")}
                        disabled={!item.enabled} title={item.enabled ? item.label : "Em breve"}
                        onClick={() => jumpTo(item.key === "companies" ? "companies" : "overview")}>
                        <Icon size={18} strokeWidth={1.8} />
                        <span>{item.label}</span>
                        {!item.enabled && <span className="nav-soon">Em breve</span>}
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </nav>
          <div className="sidebar-bottom">
            <div className="sidebar-promo">
              <div className="promo-symbol"><Sparkles size={18} /></div>
              <p className="promo-heading">Seu negócio, em movimento.</p>
              <p className="promo-caption">Gerencie todas as empresas em um só lugar.</p>
              <Button size="sm" onClick={() => setCreateOpen(true)} className="promo-button"><Plus size={15} /> Nova empresa</Button>
            </div>
            <Separator className="my-3 bg-[#eff0f0]" />
            <button className="sidebar-logout" onClick={onLogout} disabled={busy}>
              <LogOut size={17} /> <span>{busy ? "Saindo..." : "Sair da conta"}</span>
            </button>
          </div>
        </aside>
        <div className="admin-workspace">
          <header className="admin-topbar">
            <div className="topbar-left">
              <Button variant="outline" size="icon" onClick={() => setSidebarOpen(true)}
                className="mobile-menu-toggle" aria-label="Abrir menu"><Menu size={19} /></Button>
              <span className="breadcrumb-muted">Planora</span>
              <ChevronDown className="breadcrumb-separator" size={15} />
              <span className="breadcrumb-current">Superadmin</span>
              <ChevronDown className="breadcrumb-separator" size={15} />
              <span className="breadcrumb-current">Visão geral</span>
            </div>
            <div className="topbar-right">
              <button type="button" className="topbar-refresh" onClick={refresh} disabled={loading} title="Atualizar dados" aria-label="Atualizar dados">
                <RefreshCw size={18} className={cn(loading && "animate-spin")} />
              </button>
              <div className="profile-avatar" aria-hidden="true">{initials}</div>
              <div className="profile-copy">
                <strong>{name}</strong>
                <small>Superadmin</small>
              </div>
            </div>
          </header>
          <main className="admin-main" id="overview">
            <div className="dashboard-heading">
              <div>
                <p className="dashboard-eyebrow"><span className="eyebrow-dot" /> PAINEL DE CONTROLE</p>
                <h1>{greeting()}, {name} <span className="wave-emoji" aria-label="Acenando" role="img">👋</span></h1>
                <p className="dashboard-description">Visão geral de tudo o que acontece na sua plataforma.</p>
              </div>
              <div className="dashboard-actions">
                <label className="period-picker">
                  <CalendarDays size={16} />
                  <select aria-label="Período do gráfico" value={period} onChange={event => setPeriod(Number(event.target.value))}>
                    <option value={7}>Últimos 7 meses</option>
                    <option value={12}>Últimos 12 meses</option>
                  </select>
                  <ChevronDown size={14} />
                </label>
                <Button onClick={() => setCreateOpen(true)} className="create-company-button"><Plus size={17} /> Criar empresa</Button>
              </div>
            </div>

            {notice && (
              <div role="status" className="dashboard-notice">
                <Check size={17} /> <span>{notice}</span>
                <button type="button" onClick={() => setNotice("")} aria-label="Dispensar aviso"><X size={15} /></button>
              </div>
            )}
            {logoutError && <p className="dashboard-error" role="alert">{logoutError}</p>}
            {loadError && (
              <div className="dashboard-error" role="alert">
                {loadError} <Button size="sm" variant="outline" onClick={refresh}>Tentar novamente</Button>
              </div>
            )}

            <section className="metric-grid" aria-label="Indicadores principais">
              <MetricCard title="Empresas cadastradas" description="Total na sua plataforma"
                value={count(total)} icon={Building2} featured onDetails={() => jumpTo("companies")} />
              <MetricCard title="Empresas ativas" description="Negócios em operação"
                value={count(active)} icon={ShieldCheck} onDetails={() => jumpTo("companies")} />
              <MetricCard title="Novas neste mês" description="Crescimento do período"
                value={count(overview?.summary.newThisMonth ?? 0)} icon={UsersRound} onDetails={() => jumpTo("trends")} />
            </section>

            <section className="insights-grid" aria-label="Análise da plataforma">
              <Card className="platform-card gap-0 py-0 shadow-none">
                <div className="panel-heading">
                  <div>
                    <CardTitle className="panel-title">Plataformas</CardTitle>
                    <CardDescription className="panel-subtitle">Distribuição de empresas</CardDescription>
                  </div>
                  <span className="tiny-pill">01 ativa</span>
                </div>
                <div className="platform-feature">
                  <div className="platform-icon"><Store size={23} strokeWidth={1.7} /></div>
                  <div className="platform-feature-copy">
                    <strong>Planora Food</strong>
                    <span>Restaurantes e delivery</span>
                  </div>
                  <ArrowUpRight size={19} className="text-[#757e7b]" />
                </div>
                <div className="platform-meta">
                  <span>Empresas na plataforma</span>
                  <strong>{count(total)}</strong>
                </div>
                <div className="platform-progress" role="progressbar" aria-label="Participação da Planora Food"
                  aria-valuemin={0} aria-valuemax={100} aria-valuenow={total > 0 ? 100 : 0}>
                  <div style={{ width: total > 0 ? "100%" : "0%" }} />
                </div>
                <p className="platform-hint">A Planora Food é a primeira plataforma disponível.</p>
                <Separator className="platform-divider" />
                <div className="platform-bottom-stats">
                  <div className="platform-mini-stat">
                    <div className="mini-stat-icon light"><Check size={17} /></div>
                    <div><span>Ativas</span><strong>{count(active)}</strong></div>
                  </div>
                  <div className="platform-mini-stat">
                    <div className="mini-stat-icon muted"><Building2 size={17} /></div>
                    <div><span>Inativas</span><strong>{count(inactive)}</strong></div>
                  </div>
                </div>
              </Card>
              <Card id="trends" className="chart-panel gap-0 py-0 shadow-none">
                <div className="panel-heading chart-panel-heading">
                  <div>
                    <CardTitle className="panel-title">Crescimento de empresas</CardTitle>
                    <CardDescription className="panel-subtitle">Total acumulado de empresas cadastradas</CardDescription>
                  </div>
                  <span className="chart-legend"><span /> Total</span>
                </div>
                <div className="chart-number-line">
                  <strong>{count(total)}</strong>
                  <span><ArrowUpRight size={16} /> Empresas na plataforma</span>
                </div>
                {visibleTrend.length > 0 ? (
                  <div className="chart-area" aria-label="Gráfico de crescimento de empresas">
                    <div className="chart-guides" aria-hidden="true"><i /><i /><i /><i /></div>
                    <div className="chart-bars">
                      {visibleTrend.map(point => (
                        <button type="button" key={point.month} className={cn("chart-bar-column", selectedMonth === point.month && "selected")}
                          onMouseEnter={() => setHighlightedMonth(point.month)}
                          onFocus={() => setHighlightedMonth(point.month)}
                          onMouseLeave={() => setHighlightedMonth(null)}
                          aria-label={point.label + ": " + point.total + " empresas cadastradas"}>
                          <div className="chart-bar-track">
                            {selectedMonth === point.month && (
                              <div className="chart-tooltip">
                                <span>{point.label} {point.month.slice(0, 4)}</span>
                                <strong>{numberFormat.format(point.total)} empresas</strong>
                                <small>+{numberFormat.format(point.newCompanies)} no mês</small>
                              </div>
                            )}
                            <div className="chart-bar-fill" style={{ height: Math.max(3, (point.total / maxTrend) * 100) + "%" }} />
                          </div>
                          <span className="chart-bar-label">{point.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="chart-empty">Carregando gráfico...</div>
                )}
              </Card>
            </section>

            <Card id="companies" className="companies-panel gap-0 py-0 shadow-none">
              <div className="companies-heading">
                <div>
                  <CardTitle className="panel-title">Empresas</CardTitle>
                  <CardDescription className="panel-subtitle">Seus negócios cadastrados, em um só lugar.</CardDescription>
                </div>
                <div className="companies-controls">
                  <div className="company-search-field"><Search size={17} />
                    <Input aria-label="Buscar empresa" value={tableSearch} onChange={event => { setTableSearch(event.target.value); setShowAll(false) }}
                      placeholder="Buscar empresa..." />
                  </div>
                  <label className="company-filter">
                    <SlidersHorizontal size={16} />
                    <select aria-label="Filtrar empresas por status" value={statusFilter}
                      onChange={event => { setStatusFilter(event.target.value); setShowAll(false) }}>
                      <option value="all">Todas</option>
                      <option value="active">Ativas</option>
                      <option value="inactive">Inativas</option>
                    </select>
                    <ChevronDown size={13} />
                  </label>
                </div>
              </div>
              <div className="company-table-scroll">
                <table className="company-table">
                  <thead><tr><th>Empresa</th><th>Plataforma</th><th>Data de criação</th><th>Status</th><th>Contato</th></tr></thead>
                  <tbody>
                    {companies.slice(0, showAll ? 100 : 6).map(company => (
                      <tr key={company.id}>
                        <td><span className="company-name-cell"><span className="company-icon"><Store size={17} /></span><strong>{company.name}</strong></span></td>
                        <td>Planora Food</td>
                        <td>{dateFormat.format(company.createdAt)}</td>
                        <td><span className={cn("company-status", company.status === "active" ? "active" : "inactive")}>
                          <span />{company.status === "active" ? "Ativa" : "Inativa"}
                        </span></td>
                        <td>{company.phone || <span className="table-muted">Não informado</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {companies.length === 0 && (
                  <div className="companies-empty">
                    <div className="empty-icon"><Building2 size={25} /></div>
                    <strong>{tableSearch || statusFilter !== "all" ? "Nenhuma empresa encontrada" : "Sua primeira empresa começa aqui"}</strong>
                    <p>{tableSearch || statusFilter !== "all" ? "Experimente mudar os filtros." : "Cadastre uma empresa para começar a acompanhar os números da Planora."}</p>
                    {!tableSearch && statusFilter === "all" && <Button size="sm" variant="outline" onClick={() => setCreateOpen(true)}><Plus size={16} /> Cadastrar empresa</Button>}
                  </div>
                )}
              </div>
              {companies.length > 6 && (
                <div className="companies-footer">
                  <span>Exibindo {Math.min(showAll ? 100 : 6, companies.length)} de {companies.length} empresas recentes</span>
                  <Button variant="ghost" size="sm" onClick={() => setShowAll(value => !value)}>
                    {showAll ? "Mostrar menos" : "Mostrar mais"} <ArrowRight size={16} />
                  </Button>
                </div>
              )}
            </Card>
            <footer className="dashboard-footer"><span>© {new Date().getFullYear()} Planora</span><span><span className="status-dot" /> Painel Superadmin</span></footer>
          </main>
        </div>
      </div>
      <NewCompanyDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={created} />
    </div>
  )
}
