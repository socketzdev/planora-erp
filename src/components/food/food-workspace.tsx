import { lazy, Suspense } from "react"
import { ArrowLeft, ChefHat, LogOut, UserRound } from "lucide-react"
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
export function FoodWorkspace({company,companies,user,onSelect,onAccount,onLogout}:Props){
  // Owners get the same canonical shadcn dashboard structure used by the UI registry:
  // a full-height Sidebar and a topbar INSIDE SidebarInset, not a second header above it.
  if(company.role==="owner"||company.role==="manager"){
    return <div data-planora-food="true" data-food-shell className="min-h-svh bg-background text-foreground">
      <Suspense fallback={<div role="status" className="mx-auto max-w-6xl space-y-5 p-6">
        <Skeleton className="h-8 w-52"/><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0,1,2,3].map(i=><Skeleton key={i} className="h-28 rounded-xl"/>)}</div>
      </div>}>
        <FoodOwnerPanel key={company.id} companyId={company.id} companyName={company.name} role={company.role}
          userId={user.id} userEmail={user.email} companies={companies}
          onSelect={onSelect} onAccount={onAccount} onLogout={onLogout}/>
      </Suspense>
    </div>
  }
  return <div data-planora-food="true" data-food-shell className="min-h-svh bg-white text-foreground">
    <header data-food-topbar data-food-staff-topbar className="sticky top-0 z-30 border-b border-border/70 bg-white/95 backdrop-blur-xl">
      <div className="flex h-16 w-full items-center justify-between gap-3 px-4 sm:px-7 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <span data-food-brand className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted/70 text-primary">
            <ChefHat className="size-[18px]" strokeWidth={1.9}/>
          </span>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold leading-5 tracking-tight">Planora Food</p>
            <p className="truncate text-[11px] leading-4 text-muted-foreground">{company.name}</p>
          </div>
                  </div>
        <div data-food-topbar-actions className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {companies.length>1&&<Select value={company.id} onValueChange={onSelect}>
            <SelectTrigger className="h-9 max-w-[120px] rounded-lg border-border/70 bg-white text-xs shadow-none sm:max-w-[200px]" aria-label="Trocar restaurante">
              <SelectValue/>
            </SelectTrigger>
            <SelectContent>{companies.map(item=><SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>}
          <Button variant="ghost" size="sm" className="h-9 rounded-lg px-2 text-muted-foreground hover:text-foreground sm:px-3" onClick={onAccount} aria-label="Minha conta" title="Minha conta">
            <ArrowLeft className="hidden size-4 md:block"/><UserRound className="size-4 md:hidden"/>
            <span className="hidden md:inline">Conta</span>
          </Button>
          <Separator orientation="vertical" className="mx-0.5 h-5 bg-border/70"/>
          <Button variant="ghost" size="icon" className="size-9 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={()=>void onLogout()} aria-label="Sair" title="Sair">
            <LogOut className="size-4"/>
          </Button>
        </div>
      </div>
    </header>
    <Suspense fallback={<div role="status" className="mx-auto max-w-6xl space-y-5 p-5 sm:p-8">
      <Skeleton className="h-9 w-56"/><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0,1,2,3].map(i=><Skeleton key={i} className="h-32 rounded-2xl"/>)}</div>
    </div>}>
      {company.role==="waiter"
        ? <FoodWaiterPanel key={company.id} companyId={company.id} companyName={company.name} userId={user.id}/>
        : company.role==="courier"
          ? <FoodCourierPanel key={company.id} companyId={company.id} companyName={company.name}/>
          : company.role==="cashier"
            ? <FoodCashierPanel key={company.id} companyId={company.id} companyName={company.name} role="cashier"/>
            : <main className="mx-auto max-w-4xl p-8 text-sm text-muted-foreground">Seu cargo não possui painel Food nesta versão.</main>}
    </Suspense>
  </div>
}
