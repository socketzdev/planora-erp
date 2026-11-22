import {lazy,Suspense,useEffect,useState} from "react"
import {ArrowLeft,AlertCircle,RefreshCw} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card,CardContent} from "@/components/ui/card"
import {adminClient,AuthApiError,type AdminCompanyDetails,type AuthUser} from "@/lib/auth-client"
import type {TenantCompany} from "@/lib/api/tenants"

const FoodWorkspace=lazy(()=>import("@/components/food/food-workspace").then(m=>({default:m.FoodWorkspace})))

type Props={
  companyId:string
  user:AuthUser
  onBack:()=>void
  onLogout:()=>Promise<void>
  onSessionExpired:()=>void
}
export function FoodOwnerEntry({companyId,user,onBack,onLogout,onSessionExpired}:Props){
  const [details,setDetails]=useState<AdminCompanyDetails|null>(null)
  const [error,setError]=useState("")
  const [loading,setLoading]=useState(true)
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let live=true
    setLoading(true);setDetails(null);setError("")
    adminClient.companyDetails(companyId).then(({details:next})=>{
      if(live)setDetails(next)
    }).catch(reason=>{
      if(!live)return
      if(reason instanceof AuthApiError && ["UNAUTHENTICATED","FORBIDDEN"].includes(reason.code)){
        onSessionExpired()
        return
      }
      setError(reason instanceof Error?reason.message:"Não foi possível abrir o restaurante.")
    }).finally(()=>{if(live)setLoading(false)})
    return()=>{live=false}
  },[companyId,revision,onSessionExpired])

  if(details?.company.status==="active" && details.isolation.workspace.status==="ready"){
    const company:TenantCompany={
      id:details.company.id,name:details.company.name,setupStatus:"ready",
      permission:"owner",role:"owner",
    }
    return <Suspense fallback={<div role="status" className="p-8 text-sm text-muted-foreground">Carregando o painel do proprietário...</div>}>
      <FoodWorkspace key={company.id} company={company} companies={[company]} user={user}
        onSelect={()=>{}} onAccount={onBack} onLogout={onLogout}
        adminMode adminCanWrite={user.platformRole==="owner"||user.platformRole==="admin"}/>
    </Suspense>
  }

  return <main data-food-owner-entry className="min-h-svh bg-white px-4 py-8 text-foreground sm:px-6">
    <div className="mx-auto max-w-3xl space-y-5">
      <Button variant="outline" onClick={onBack}>
        <ArrowLeft className="size-4"/> Voltar aos detalhes da empresa
      </Button>
      <h1 className="text-2xl font-semibold tracking-tight">Painel do proprietário · Planora Food</h1>
      {loading?<p role="status" className="text-sm text-muted-foreground">Verificando a empresa selecionada...</p>:
        <Card className="border-[#e7ebe8] shadow-none"><CardContent className="space-y-3">
          <p className="flex items-center gap-2 text-sm font-medium">
            <AlertCircle className="size-4 text-amber-600"/>
            {error || (details?.company.status!=="active"
              ?"Esta empresa está desativada."
              :"O ambiente Food ainda não foi preparado. Prepare-o nos detalhes da empresa.")}
          </p>
          {error&&<Button variant="outline" size="sm" onClick={()=>setRevision(n=>n+1)}>
            <RefreshCw className="size-4"/> Tentar novamente
          </Button>}
        </CardContent></Card>}
    </div>
  </main>
}
