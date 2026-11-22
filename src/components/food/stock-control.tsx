import { useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { foodClient, type FoodStockItem } from "@/lib/api/food"

const integer=(value:string)=>/^\d{1,10}$/.test(value)?Number(value):null

export function FoodStockControl({companyId,items,item,disabled,onClose,onChanged}:{
  companyId:string;items:FoodStockItem[];item:FoodStockItem|null;disabled:boolean
  onClose:()=>void;onChanged:()=>Promise<void>
}){
  const [outputId,setOutputId]=useState("")
  const [quantity,setQuantity]=useState("")
  const [ingredients,setIngredients]=useState<Record<string,string>>({})
  const [note,setNote]=useState("")
  const [error,setError]=useState("")
  const [busy,setBusy]=useState(false)
  const dispatch=useRef<{fingerprint:string;key:string}|null>(null)
  const lock=useRef(false)
  const output=items.find(stock=>stock.id===outputId)
  const active=items.filter(stock=>Boolean(stock.active))
  const lines=active.filter(stock=>stock.id!==outputId&&ingredients[stock.id]?.trim())
    .map(stock=>({id:stock.id,quantity:integer(ingredients[stock.id])}))
  const amount=integer(quantity)
  const ready=amount!==null&&amount<=1000000000&&note.trim().length>=4&&
    (item!==null||(Boolean(output)&&amount>0&&lines.length>0&&lines.length<=20&&lines.every(line=>line.quantity!==null&&line.quantity>0)))
  async function submit(event:FormEvent){
    event.preventDefault()
    if(!ready||amount===null||disabled||lock.current)return
    lock.current=true
    setBusy(true);setError("")
    const cleanNote=note.trim()
    const fingerprint=JSON.stringify([item?.id,item?.quantity,outputId,amount,lines,cleanNote])
    if(dispatch.current?.fingerprint!==fingerprint)dispatch.current={fingerprint,key:crypto.randomUUID()}
    const key=dispatch.current.key
    try{
      if(item)await foodClient.countStock(companyId,item.id,item.quantity,amount,cleanNote,key)
      else await foodClient.production(companyId,outputId,amount,
        lines.map(line=>({id:line.id,quantity:line.quantity??0})),cleanNote,key)
      await onChanged()
      onClose()
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível registrar o estoque.")}
    finally{lock.current=false;setBusy(false)}
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose()}}>
    <DialogContent className="max-h-[85svh] max-w-lg overflow-y-auto">
      <DialogTitle>{item?"Conferir "+item.name:"Registrar produção em lote"}</DialogTitle>
      <DialogDescription>{item?"Compare a quantidade contada com o saldo do sistema.":"Informe o rendimento e quanto de cada ingrediente foi usado."}</DialogDescription>
      <form className="space-y-3" onSubmit={submit}>
        {item?<div className="rounded-2xl border border-[#e7ece8] bg-[#fafcfb] p-4 text-sm">
          <p>Saldo previsto: {item.quantity} {item.unit}</p>
          <p>Baixa líquida de pedidos em 7 dias: {item.salesConsumption7d} {item.unit}</p>
          {amount!==null&&<p>Diferença: {amount-item.quantity} {item.unit}</p>}
        </div>:<label className="block text-sm">Item produzido
          <Select value={outputId} onValueChange={setOutputId}>
            <SelectTrigger aria-label="Item produzido"><SelectValue placeholder="Selecione o rendimento"/></SelectTrigger>
            <SelectContent>{active.map(stock=><SelectItem key={stock.id} value={stock.id}>{stock.name} ({stock.unit})</SelectItem>)}</SelectContent>
          </Select>
        </label>}
        <label className="block text-sm">{item?"Quantidade contada":"Quantidade produzida"} {item?.unit??output?.unit}
          <Input required type="number" min={item?0:1} max={1000000000} value={quantity}
            onChange={event=>setQuantity(event.target.value)}/>
        </label>
        {!item&&output&&<fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-medium">Ingredientes usados</legend>
          {active.filter(stock=>stock.id!==outputId).map(stock=><label key={stock.id} className="block text-xs" >
            {stock.name} ({stock.unit})
            <Input type="number" min={1} max={stock.quantity} value={ingredients[stock.id]??""}
              onChange={event=>{
                const value=event.target.value
                setIngredients(old=>({...old,[stock.id]:value}))
              }}/>
          </label>)}
        </fieldset>}
        <label className="block text-sm">Justificativa ou identificação
          <Input required minLength={4} maxLength={120} value={note} onChange={event=>setNote(event.target.value)}/>
        </label>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={!ready||busy||disabled}>{item?"Registrar contagem":"Registrar lote"}</Button>
      </form>
    </DialogContent>
  </Dialog>
}
