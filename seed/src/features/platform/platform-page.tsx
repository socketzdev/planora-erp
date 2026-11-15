import { useState, type FormEvent } from "react"
import { ArrowUpRight, Check, CircleCheck, CreditCard, LockKeyhole, Plus, ShieldCheck, Store } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PageHeading } from "@/app/page-heading"
import type { Company, Screen } from "@/lib/planora"

type Props = {
  screen: Extract<Screen, "companies" | "plans" | "settings">
  companies: Company[]
  onAddCompany: (company: Company) => void
}

export function PlatformPage({ screen, companies, onAddCompany }: Props) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [plan, setPlan] = useState<Company["plan"]>("Essencial")
  const [filter, setFilter] = useState("")

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim() || !phone.trim()) return
    const company: Company = {
      id: "DEMO-" + String(Date.now()),
      name: name.trim(),
      phone: phone.trim(),
      plan,
      status: "Em implantação",
    }
    onAddCompany(company)
    setName("")
    setPhone("")
    setPlan("Essencial")
    setOpen(false)
  }

  if (screen === "companies") {
    const visibleCompanies = companies.filter((company) => company.name.toLowerCase().includes(filter.toLowerCase()))
    return (
      <>
        <PageHeading
          eyebrow="Superadmin / Organizações"
          title="Empresas"
          description="Gerencie as organizações cadastradas na plataforma."
          action={<Button className="rounded-xl bg-[#1d251f] text-white hover:bg-[#303b32]" onClick={() => setOpen(true)}><Plus className="mr-2 size-4" />Criar empresa</Button>}
        />
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          {[
            { label: "Total de empresas", value: companies.length },
            { label: "Empresas ativas", value: companies.filter((company) => company.status === "Ativa").length },
            { label: "Em implantação", value: companies.filter((company) => company.status === "Em implantação").length },
          ].map(({ label, value }) => (
            <Card className="planora-card rounded-[18px] border-neutral-100 shadow-none" key={label}><CardContent className="p-5"><p className="text-[12px] text-muted-foreground">{label}</p><p className="mt-3 text-[28px] font-semibold tracking-tight">{value}</p></CardContent></Card>
          ))}
        </div>
        <Card className="planora-card overflow-hidden rounded-[22px] border-neutral-100 shadow-none">
          <CardContent className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-100 p-5">
              <h2 className="text-[14px] font-semibold">Organizações</h2>
              <Input aria-label="Buscar empresa" className="max-w-56 rounded-xl" placeholder="Buscar empresa..." value={filter} onChange={(event) => setFilter(event.target.value)} />
            </div>
            <div className="divide-y divide-neutral-100">{visibleCompanies.map((company) => (
              <div key={company.id} className="flex flex-wrap items-center gap-4 px-5 py-5">
                <div className="flex size-11 items-center justify-center rounded-[13px] bg-[#f3f7f3]"><Store className="size-5 text-[#649169]" strokeWidth={1.6}/></div>
                <div className="min-w-36 flex-1"><p className="text-[13px] font-semibold">{company.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{company.phone} · {company.id}</p></div>
                <Badge variant="outline" className="rounded-full text-[11px]">{company.plan}</Badge>
                <Badge className={["rounded-full border-0 text-[11px]",company.status === "Ativa"?"bg-[#edf7ed] text-[#398149]":"bg-amber-50 text-amber-700"].join(" ")}>{company.status}</Badge>
                <ArrowUpRight className="size-4 text-neutral-400" />
              </div>
            ))}{visibleCompanies.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma empresa encontrada.</p>}</div>
          </CardContent>
        </Card>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="rounded-[24px] sm:max-w-[470px]">
            <DialogHeader>
              <div className="mb-2 flex size-11 items-center justify-center rounded-[15px] bg-[#f2f7f2]"><Store className="size-5 text-[#538c5a]" /></div>
              <DialogTitle className="text-[22px] tracking-tight">Nova empresa</DialogTitle>
              <DialogDescription>Cadastre uma organização no protótipo. A criação real e o provisionamento automático virão com o backend.</DialogDescription>
            </DialogHeader>
            <form onSubmit={create} className="mt-3 space-y-5">
              <label className="block space-y-2"><span className="text-[12px] font-medium">Nome da empresa</span><Input required maxLength={100} placeholder="Ex.: Bistrô Aurora" className="h-11 rounded-xl" value={name} onChange={(event) => setName(event.target.value)}/></label>
              <label className="block space-y-2"><span className="text-[12px] font-medium">Telefone comercial</span><Input required maxLength={30} type="tel" placeholder="(00) 00000-0000" className="h-11 rounded-xl" value={phone} onChange={(event) => setPhone(event.target.value)}/></label>
              <div className="space-y-2"><label className="text-[12px] font-medium">Plano inicial</label><Select value={plan} onValueChange={(value) => setPlan(value as Company["plan"])}><SelectTrigger className="h-11 w-full rounded-xl"><SelectValue placeholder="Selecione um plano"/></SelectTrigger><SelectContent><SelectItem value="Essencial">Essencial</SelectItem><SelectItem value="Profissional">Profissional</SelectItem></SelectContent></Select></div>
              <div className="flex items-start gap-2 rounded-xl bg-[#f7f9f7] p-3 text-[11px] leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#6c996f]"/>Este cadastro permanece somente na memória do navegador durante a demonstração.</div>
              <DialogFooter><Button type="button" variant="outline" className="rounded-xl" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" className="rounded-xl bg-[#1d251f] text-white hover:bg-[#303b32]">Criar empresa <Check className="ml-2 size-4"/></Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </>
    )
  }

  if (screen === "plans") {
    return (
      <>
        <PageHeading eyebrow="Superadmin / Comercial" title="Planos" description="Uma estrutura simples para diferentes tamanhos de operação." />
        <div className="grid max-w-4xl gap-5 md:grid-cols-2">
          {[
            { name:"Essencial", description:"Para quem está começando a organizar a operação.", features:["Controle de mesas","Pedidos e produtos","Clientes","Relatórios básicos"] },
            { name:"Profissional", description:"Para operações que precisam de mais controle.", features:["Tudo do Essencial","Gestão avançada","Múltiplos operadores","Relatórios completos"] },
          ].map((item, i) => (
            <Card key={item.name} className="planora-card rounded-[22px] border-neutral-100 shadow-none"><CardContent className="p-7"><div className="flex items-center justify-between"><div className="flex size-11 items-center justify-center rounded-[14px] bg-[#f3f7f3]"><CreditCard className="size-5 text-[#5f9666]"/></div>{i === 1 && <Badge variant="secondary" className="rounded-full text-[11px]">Mais completo</Badge>}</div><h2 className="mt-6 text-xl font-semibold tracking-tight">{item.name}</h2><p className="mt-2 min-h-10 text-[13px] leading-relaxed text-muted-foreground">{item.description}</p><div className="mt-6 space-y-3">{item.features.map((feature)=><div key={feature} className="flex items-center gap-3 text-[12px]"><CircleCheck className="size-4 text-[#6fa477]"/>{feature}</div>)}</div><p className="mt-8 rounded-xl border border-dashed border-neutral-200 p-3 text-xs text-muted-foreground">Preços e cobrança serão configurados futuramente.</p></CardContent></Card>
          ))}
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeading eyebrow="Sistema / Preferências" title="Configurações" description="Preferências gerais da experiência Planora." />
      <div className="max-w-3xl space-y-4">
        {[{title:"Identidade e segurança",description:"Autenticação, sessões e permissões serão gerenciadas pelo serviço de identidade.",icon:LockKeyhole},{title:"Organização",description:"Informações fiscais e operacionais por empresa.",icon:Store},{title:"Assinaturas",description:"Cobrança e contratação serão habilitadas em uma fase futura.",icon:CreditCard}].map(({title,description,icon:Icon})=><Card key={title} className="planora-card rounded-[18px] border-neutral-100 shadow-none"><CardContent className="flex items-start gap-4 p-6"><div className="flex size-10 items-center justify-center rounded-xl bg-[#f5f7f5]"><Icon className="size-[18px] text-neutral-600"/></div><div><h2 className="text-[13px] font-semibold">{title}</h2><p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{description}</p></div></CardContent></Card>)}
      </div>
    </>
  )
}
