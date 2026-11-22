import { useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { brl, foodClient, type FoodDeliveryZone } from "@/lib/api/food"

export function DeliveryZones({companyId,zones,disabled,onChanged}:{
  companyId:string;zones:FoodDeliveryZone[];disabled:boolean;onChanged:()=>Promise<void>
}){
  const [draft,setDraft]=useState<{id?:string;name:string;fee:string;eta:string;active:boolean}|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const lock=useRef(false)
  async function save(event:FormEvent){
    event.preventDefault()
    if(!draft||disabled||lock.current)return
    const fee=draft.fee.trim().replace(",",".")
    if(!/^\d{1,4}(?:\.\d{1,2})?$/.test(fee)){
      setError("Informe a taxa em reais com até duas casas decimais.")
      return
    }
    lock.current=true;setBusy(true);setError("")
    try{
      await foodClient.saveZone(companyId,{id:draft.id,name:draft.name,feeCents:Math.round(Number(fee)*100),etaMinutes:Number(draft.eta),active:draft.active})
      await onChanged();setDraft(null)
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível salvar o bairro.")}
    finally{lock.current=false;setBusy(false)}
  }
  return <section data-food-group aria-label="Bairros de entrega" className="space-y-3 rounded-[20px] border border-[#e6ece8] bg-white p-5 shadow-none">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">Bairros de entrega</h3>
      <Button variant="outline" size="sm" disabled={disabled} onClick={()=>{setError("");setDraft({name:"",fee:"0",eta:"30",active:true})}}>Novo bairro</Button>
    </div>
    {zones.length===0&&<p className="text-sm text-muted-foreground">Nenhum bairro configurado.</p>}
    {zones.map(zone=><div data-food-row key={zone.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1ed] py-2.5 text-xs">
      <span>{zone.name} · {brl(zone.feeCents)} · {zone.etaMinutes} min{!zone.active&&" · Inativo"}</span>
      <Button size="sm" variant="ghost" disabled={disabled} onClick={()=>{setError("");setDraft({
        id:zone.id,name:zone.name,fee:(zone.feeCents/100).toFixed(2).replace(".",","),eta:String(zone.etaMinutes),active:Boolean(zone.active),
      })}}>Editar</Button>
    </div>)}
    <Dialog open={Boolean(draft)} onOpenChange={open=>{if(!open&&!busy)setDraft(null)}}>
      <DialogContent>
        <DialogTitle>Configurar bairro</DialogTitle>
        <DialogDescription>A taxa e o prazo ficam registrados quando o pedido é confirmado.</DialogDescription>
        {draft&&<form className="space-y-3" onSubmit={save}>
          <label className="block text-xs">Bairro<Input required minLength={2} maxLength={60} value={draft.name}
            onChange={event=>setDraft({...draft,name:event.target.value})}/></label>
          <label className="block text-xs">Taxa em reais<Input required inputMode="decimal" value={draft.fee}
            onChange={event=>setDraft({...draft,fee:event.target.value})}/></label>
          <label className="block text-xs">Prazo em minutos<Input required type="number" min={1} max={300} value={draft.eta}
            onChange={event=>setDraft({...draft,eta:event.target.value})}/></label>
          <label data-food-check-control className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.active}
            onChange={event=>setDraft({...draft,active:event.target.checked})}/> Disponível para novos pedidos</label>
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button disabled={busy||disabled} type="submit">Salvar bairro</Button>
        </form>}
      </DialogContent>
    </Dialog>
  </section>
}
