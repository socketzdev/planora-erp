import { lazy, Suspense } from "react"
import { ArrowLeft, ChefHat, LogOut, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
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
  adminMode?:boolean;adminCanWrite?:boolean
}
export function FoodWorkspace({company,companies,user,onSelect,onAccount,onLogout,adminMode=false,adminCanWrite=true}:Props){
  return <div data-planora-food="true" className="min-h-svh bg-white text-foreground max-md:bg-[#f5f5f7]">
    <header data-food-topbar className="sticky top-0 z-30 border-b border-[#e7ebe8] bg-white/95 backdrop-blur-xl max-md:bg-white/85">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span data-food-brand className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#ecf8ef] text-[#228050]"><ChefHat className="size-4"/></span>
          <div className="min-w-0"><p className="text-sm font-semibold tracking-tight">Planora Food</p>
            <p className="truncate text-[11px] text-muted-foreground">{adminMode?"Superadmin · Painel do proprietário":company.role==="owner"?"Proprietário":company.role==="manager"?"Gerência":company.role==="waiter"?"Atendimento":company.role==="cashier"?"Caixa":"Entregas"}</p>
          </div>
        </div>
        <div data-food-topbar-actions className="flex min-w-0 items-center gap-2">
          {companies.length>1&&<Select value={company.id} onValueChange={onSelect}>
            <SelectTrigger className="max-w-40" aria-label="Trocar restaurante"><SelectValue/></SelectTrigger>
            <SelectContent>{companies.map(item=><SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>}
          <Button variant="ghost" size="sm" onClick={onAccount} aria-label={adminMode?"Voltar ao Superadmin":"Minha conta"} title={adminMode?"Voltar ao Superadmin":"Minha conta"}>{adminMode?<ArrowLeft className="size-4"/>:<><ArrowLeft className="hidden size-4 md:block"/><UserRound className="size-4 md:hidden"/></>}<span className="hidden md:inline">{adminMode?"Voltar ao Superadmin":"Conta"}</span></Button>
          <Button variant="ghost" size="sm" onClick={()=>void onLogout()} aria-label="Sair" title="Sair"><LogOut className="size-4"/></Button>
        </div>
      </div>
    </header>
    <Suspense fallback={<p role="status" className="mx-auto max-w-5xl p-6 text-sm text-muted-foreground">Carregando ambiente Food...</p>}>
      {company.role==="owner"||company.role==="manager"
        ? <FoodOwnerPanel companyId={company.id} companyName={company.name} role={company.role} userId={user.id} adminMode={adminMode} adminCanWrite={adminCanWrite}/>
        : company.role==="waiter"
          ? <FoodWaiterPanel companyId={company.id} companyName={company.name} userId={user.id}/>
          : company.role==="courier"
            ? <FoodCourierPanel companyId={company.id} companyName={company.name}/>
          : company.role==="cashier"
            ? <FoodCashierPanel companyId={company.id} companyName={company.name} role="cashier"/>
            : <main className="mx-auto max-w-4xl p-6 text-sm text-muted-foreground">Seu cargo não possui painel Food nesta versão.</main>}
    </Suspense>
  </div>
}
