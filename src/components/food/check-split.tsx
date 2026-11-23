import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { brl, foodClient, type FoodCashAccount, type FoodCheckLine, type FoodSharePlan } from "@/lib/api/food"

type Line = FoodCheckLine & {orderId:string}
const lineKey=(line:Line)=>line.orderId+":"+line.position

export function FoodSplitDialog({companyId,account,onClose,onChanged}:{
  companyId:string;account:FoodCashAccount;onClose:()=>void;onChanged:()=>Promise<void>
}) {
  const [mode,setMode]=useState<"equal"|"items">("equal")
  const [labels,setLabels]=useState(["Pessoa 1","Pessoa 2"])
  const [options,setOptions]=useState<{items:Line[];hasMore:boolean}|null>(null)
  const [assigned,setAssigned]=useState<Record<string,number[]>>({})
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const lock=useRef(false)
  useEffect(()=>{
    let active=true
    if(mode==="items")foodClient.splitOptions(companyId,account.targetId)
      .then(value=>{if(active)setOptions(value)})
      .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Não foi possível consultar os itens.")})
    return()=>{active=false}
  },[companyId,account.targetId,mode])
  const totals=labels.map((_,index)=>(options?.items??[]).reduce((sum,line)=>
    sum+(assigned[lineKey(line)]?.[index]??0)*line.unitPriceCents,0))
  const complete=options?.items.length && !options.hasMore && options.items.every(line=>
    labels.reduce((sum,_,index)=>sum+(assigned[lineKey(line)]?.[index]??0),0)===line.quantity)
      && totals.every(total=>total>0)
  async function save(plan:FoodSharePlan){
    if(lock.current)return
    lock.current=true
    setBusy(true);setError("")
    try{await foodClient.splitCheck(companyId,account.targetId,plan);await onChanged();onClose()}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível dividir a conta.")}
    finally{lock.current=false;setBusy(false)}
  }
  function confirm(){
    if(mode==="items"&&!complete)return
    void save({mode,people:labels.map((label,index)=>({
      label,
      ...(mode==="items"&&{items:(options?.items??[]).flatMap(line=>{
        const quantity=assigned[lineKey(line)]?.[index]??0
        return quantity?[{orderId:line.orderId,position:line.position,quantity}]:[]
      })}),
    }))})
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose()}}>
    <DialogContent className="max-h-[85svh] max-w-xl overflow-y-auto">
      <DialogTitle>Dividir conta</DialogTitle>
      <DialogDescription>Distribua o total da comanda e selecione cada parte ao registrar o recebimento.</DialogDescription>
      <div className="flex flex-wrap gap-2">
        <Button variant={mode==="equal"?"default":"outline"} aria-pressed={mode==="equal"} onClick={()=>setMode("equal")}>Por pessoa</Button>
        <Button variant={mode==="items"?"default":"outline"} aria-pressed={mode==="items"} onClick={()=>setMode("items")}>Por item</Button>
      </div>
      <div className="space-y-2">
        {labels.map((label,index)=><label key={index} className="block space-y-1 text-xs">
          Parte {index+1}
          <Input maxLength={40} value={label} onChange={event=>{
            const value=event.target.value
            setLabels(old=>old.map((name,i)=>i===index?value:name))
          }}/>
          {mode==="items"&&<span>{brl(totals[index])}</span>}
        </label>)}
        <div className="flex flex-wrap gap-2">
          {labels.length<12&&<Button size="sm" variant="outline" onClick={()=>setLabels(old=>[...old,"Pessoa "+(old.length+1)])}>Adicionar pessoa</Button>}
          {labels.length>2&&<Button size="sm" variant="ghost" onClick={()=>setLabels(old=>old.slice(0,-1))}>Remover última pessoa</Button>}
        </div>
      </div>
      {mode==="items"&&<div className="space-y-3">
        {!options&&!error&&<p role="status" className="text-sm text-muted-foreground">Consultando itens…</p>}
        {options?.hasMore&&<p className="text-sm text-muted-foreground">Esta conta supera 250 linhas. Use a divisão por pessoa.</p>}
        {options&&!options.hasMore&&options.items.map(line=><fieldset key={lineKey(line)} className="rounded-xl border border-border bg-muted/35 p-3.5">
          <legend className="px-1 text-sm font-medium">{line.quantity} × {line.name}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {labels.map((label,index)=><label key={index} className="min-w-0 break-words text-xs">{label}
              <Input type="number" inputMode="numeric" min={0}
                max={Math.max(0,line.quantity-labels.reduce((sum,_,i)=>i===index?sum:sum+(assigned[lineKey(line)]?.[i]??0),0))}
                aria-label={line.name+" para "+label} value={assigned[lineKey(line)]?.[index]??0}
                onChange={event=>{
                  const requested=Math.max(0,Math.trunc(Number(event.target.value)||0))
                  setAssigned(old=>{
                    const previous=old[lineKey(line)]??[]
                    const usedByOthers=labels.reduce((sum,_,i)=>i===index?sum:sum+(previous[i]??0),0)
                    const quantity=Math.min(Math.max(0,line.quantity-usedByOthers),requested)
                    return {...old,[lineKey(line)]:labels.map((_,i)=>i===index?quantity:previous[i]??0)}
                  })
                }}/>
            </label>)}
          </div>
        </fieldset>)}
      </div>}
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {Boolean(account.shares?.length)&&<Button variant="outline" disabled={busy} onClick={()=>void save({mode:"clear"})}>Remover divisão</Button>}
        <Button disabled={busy||labels.some(label=>!label.trim())||(mode==="items"&&!complete)} onClick={confirm}>Confirmar divisão</Button>
      </div>
    </DialogContent>
  </Dialog>
}
