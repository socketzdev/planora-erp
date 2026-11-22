import { lazy, Suspense } from "react"
import { ArrowLeft, ChefHat, ChevronDown, LogOut, UserRound } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { AuthUser } from "@/lib/auth-client"
import type { TenantCompany } from "@/lib/api/tenants"

const FoodOwnerPanel=lazy(()=>import("./owner-panel").then(m=>({default:m.FoodOwnerPanel})))
const FoodWaiterPanel=lazy(()=>import("./waiter-panel").then(m=>({default:m.FoodWaiterPanel})))
const FoodCourierPanel=lazy(()=>import("./courier-panel").then(m=>({default:m.FoodCourierPanel})))
const FoodCashierPanel=lazy(()=>import("./cashier-panel").then(m=>({default:m.FoodCashierPanel})))

type Props={
  company:TenantCompany;companies:TenantCompany[];user:AuthUser
  onSelect:(value:string)=>void;onAccount:()=>void;onLogout:()=>Promise<void>
}
const roleName:Record<TenantCompany["role"],string>={
  owner:"Proprietário",manager:"Gerência",waiter:"Atendimento",
  cashier:"Caixa",courier:"Entregas",viewer:"Consulta",
}

export function FoodWorkspace({company,companies,user,onSelect,onAccount,onLogout}:Props){
  return <div data-planora-food="true" data-food-shell className="min-h-svh bg-[#f8faf9] text-foreground">
    <header data-food-topbar className="sticky top-0 z-30 border-b border-[#e9eeeb] bg-white/95 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-[1480px] items-center justify-between gap-3 px-4 sm:px-7 lg:px-9">
        <div className="flex min-w-0 items-center gap-3">
          <span data-food-brand className="flex size-10 shrink-0 items-center justify-center rounded-[14px] border border-[#dceee2] bg-[#f0faf3] text-[#27754b]">
            <ChefHat className="size-5" strokeWidth={1.9}/>
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold leading-5 tracking-[-.025em]">Planora <span className="text-[#2d8654]">Food</span></p>
            <p className="truncate text-[11px] leading-4 text-muted-foreground">{company.name}</p>
          </div>
          <Separator orientation="vertical" className="mx-2 hidden h-7 lg:block"/>
          <Badge variant="secondary" className="hidden rounded-lg border border-[#e7ebe8] bg-[#f6f8f7] px-2.5 py-1 text-[11px] font-medium text-[#536359] shadow-none lg:inline-flex">{roleName[company.role]}</Badge>
        </div>
        <div data-food-topbar-actions className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {companies.length>1&&<Select value={company.id} onValueChange={onSelect}>
            <SelectTrigger className="h-9 max-w-[130px] rounded-xl border-[#e7ebe8] bg-white text-xs shadow-none sm:max-w-[215px]" aria-label="Trocar restaurante">
              <SelectValue/>
              <ChevronDown className="sr-only"/>
            </SelectTrigger>
            <SelectContent>{companies.map(item=><SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>}
          <Button variant="ghost" size="sm" className="h-9 rounded-xl px-2.5 text-[#57645b] hover:bg-[#f2f6f3] sm:px-3" onClick={onAccount} aria-label="Minha conta" title="Minha conta">
            <ArrowLeft className="hidden size-4 md:block"/><UserRound className="size-4 md:hidden"/>
            <span className="hidden md:inline">Conta</span>
          </Button>
          <Separator orientation="vertical" className="mx-0.5 h-5"/>
          <Button variant="ghost" size="icon" className="size-9 rounded-xl text-[#69766c] hover:bg-red-50 hover:text-red-600" onClick={()=>void onLogout()} aria-label="Sair" title="Sair">
            <LogOut className="size-4"/>
          </Button>
        </div>
      </div>
    </header>
    <Suspense fallback={<div role="status" className="mx-auto max-w-6xl space-y-5 p-5 sm:p-8">
      <Skeleton className="h-9 w-56"/><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0,1,2,3].map(i=><Skeleton key={i} className="h-32 rounded-2xl"/>)}</div>
    </div>}>
      {company.role==="owner"||company.role==="manager"
        ? <FoodOwnerPanel companyId={company.id} companyName={company.name} role={company.role} userId={user.id}/>
        : company.role==="waiter"
          ? <FoodWaiterPanel companyId={company.id} companyName={company.name} userId={user.id}/>
          : company.role==="courier"
            ? <FoodCourierPanel companyId={company.id} companyName={company.name}/>
            : company.role==="cashier"
              ? <FoodCashierPanel companyId={company.id} companyName={company.name} role="cashier"/>
              : <main className="mx-auto max-w-4xl p-8 text-sm text-muted-foreground">Seu cargo não possui painel Food nesta versão.</main>}
    </Suspense>
  </div>
}
