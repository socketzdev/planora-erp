import { useCallback, useEffect, useState } from "react"
import { CheckCircle2, MapPin, PackageCheck, RefreshCw, Truck } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { brl, foodClient, type FoodOrder } from "@/lib/api/food"

type Delivery=Pick<FoodOrder,"id"|"customerName"|"deliveryAddress"|"status"|"totalCents"|"createdAt"|"updatedAt">
export function FoodCourierPanel({companyId,companyName}:{companyId:string;companyName:string}){
  const [deliveries,setDeliveries]=useState<Delivery[]>([])
  const [canWrite,setCanWrite]=useState(false)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [busy,setBusy]=useState(false)
  const [confirmId,setConfirmId]=useState<string|null>(null)
  const [confirmationKey,setConfirmationKey]=useState("")
  const [tab,setTab]=useState<"active"|"history">("active")
  const refresh=useCallback(async()=>{
    setLoading(true)
    try{
      const result=await foodClient.deliveries(companyId)
      setDeliveries(result.deliveries)
      setCanWrite(result.canWrite)
      setError("")
    }catch(reason){
      setError(reason instanceof Error?reason.message:"Não foi possível verificar as entregas.")
      setDeliveries([])
    }finally{setLoading(false)}
  },[companyId])
  useEffect(()=>{void refresh()},[refresh])
  const selected=deliveries.find(item=>item.id===confirmId)
  async function confirmDelivery(){
    if(!selected||busy)return
    setBusy(true)
    try{
      await foodClient.completeDelivery(companyId,selected.id,confirmationKey)
      setConfirmId(null)
      await refresh()
    }catch(reason){setError(reason instanceof Error?reason.message:"A entrega não foi confirmada.")}
    finally{setBusy(false)}
  }
  const filtered=deliveries.filter(item=>tab==="history"
    ? item.status==="delivered"||item.status==="cancelled"
    : item.status!=="delivered"&&item.status!=="cancelled")
  return <main data-planora-food-mobile="courier" className="mx-auto w-full max-w-lg space-y-5 px-4 pb-32 pt-6 sm:px-6">
    <div className="flex items-start justify-between gap-4">
      <div><p className="text-[12px] font-semibold text-[#29915b]">MINHAS ENTREGAS</p>
        <h1 className="mt-1 text-[27px] font-semibold tracking-tight">Rota do dia</h1>
        <p className="mt-1 text-sm text-muted-foreground">{companyName}</p></div>
      <Button variant="outline" size="icon" onClick={()=>void refresh()} aria-label="Atualizar entregas"><RefreshCw className="size-4"/></Button>
    </div>
    {!canWrite&&!loading&&<p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">As entregas estão temporariamente bloqueadas pela licença. Nada foi marcado como concluído.</p>}
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#e9ecea] p-1">
      <button type="button" className={"min-h-11 rounded-xl text-sm font-medium "+(tab==="active"?"bg-white shadow-sm":"text-muted-foreground")} onClick={()=>setTab("active")}>Em andamento</button>
      <button type="button" className={"min-h-11 rounded-xl text-sm font-medium "+(tab==="history"?"bg-white shadow-sm":"text-muted-foreground")} onClick={()=>setTab("history")}>Histórico</button>
    </div>
    {loading?<p role="status" className="text-sm text-muted-foreground">Consultando entregas...</p>:
      filtered.length===0?<Card className="border-[#e6eae7] shadow-none"><CardContent className="flex flex-col items-center gap-2 py-7 text-center"><Truck className="size-7 text-[#72ac8a]"/><p className="font-medium">Nenhuma entrega nesta lista</p><p className="text-xs text-muted-foreground">Novas entregas aparecerão quando a gerência atribuí-las.</p></CardContent></Card>:
      <div className="space-y-3">{filtered.map(item=><Card key={item.id} className="gap-3 rounded-[22px] border-[#e6eae7] py-4 shadow-none">
        <CardContent className="space-y-3 px-5">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold">{item.customerName}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})} · {brl(item.totalCents)}</p></div>
            <Badge variant={item.status==="dispatched"?"success":"secondary"}>{item.status==="dispatched"?"Saiu para entrega":item.status==="delivered"?"Entregue":item.status==="ready"?"Pronto":item.status==="preparing"?"Preparando":"Pendente"}</Badge></div>
          <div className="flex items-start gap-2 rounded-xl bg-[#f7f8f7] p-3 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-[#7d9185]"/><span className="break-words">{item.deliveryAddress}</span></div>
          {item.status==="dispatched"&&<Button className="min-h-12 w-full" disabled={!canWrite||busy} onClick={()=>{setConfirmId(item.id);setConfirmationKey(crypto.randomUUID())}}><PackageCheck className="size-4"/> Confirmar entrega</Button>}
        </CardContent></Card>)}</div>}
    <p className="px-1 text-[11px] text-muted-foreground">Confirmações exigem internet e acesso ativo. O painel não rastreia sua localização.</p>
    <Dialog open={Boolean(selected)} onOpenChange={value=>{if(!value&&!busy)setConfirmId(null)}}>
      <DialogContent className="max-w-sm gap-4 p-6">
        <CheckCircle2 className="size-7 text-[#278753]"/>
        <DialogTitle className="text-lg">Entrega realizada?</DialogTitle>
        <DialogDescription>Confirme apenas depois de entregar o pedido a {selected?.customerName}. Esta ação registra seu usuário, a entrega e o horário.</DialogDescription>
        <div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={busy} onClick={()=>setConfirmId(null)}>Voltar</Button><Button disabled={busy} onClick={()=>void confirmDelivery()}>Sim, entregue</Button></div>
      </DialogContent>
    </Dialog>
  </main>
}
