import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { FoodOrderItem, FoodProduct } from "@/lib/api/food"

export function OfflineOrderEditor({products,initial,busy,error,onClose,onSave}:{
  products:FoodProduct[];initial:FoodOrderItem[];busy:boolean;error:string
  onClose:()=>void;onSave:(items:FoodOrderItem[])=>void
}){
  const [items,setItems]=useState(initial)
  const active=products.filter(product=>product.active)
  const available=active.filter(product=>product.stockAvailable!==false&&product.stockAvailable!==0)
  const nextProduct=available.find(product=>!items.some(item=>item.productId===product.id))
  const valid=items.length>0 && items.length<=30 && items.every(item=>Number.isInteger(item.quantity)&&item.quantity>=1&&item.quantity<=99&&
    available.some(product=>product.id===item.productId))
    && new Set(items.map(item=>item.productId)).size===items.length
  return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose()}}>
    <DialogContent className="max-h-[85svh] max-w-lg overflow-y-auto">
      <DialogTitle>Corrigir pedido offline</DialogTitle>
      <DialogDescription>Ajuste ou substitua os itens e reenvie o pedido quando estiver conectado.</DialogDescription>
      {items.map((item,index)=><div key={index} className="space-y-3 rounded-2xl border border-[#e7ece8] bg-[#fafcfb] p-4">
        <Select value={item.productId} onValueChange={id=>setItems(old=>old.map((line,i)=>i===index?{...line,productId:id}:line))}>
          <SelectTrigger aria-label={"Produto do item "+(index+1)}><SelectValue/></SelectTrigger>
          <SelectContent>
            {!active.some(product=>product.id===item.productId)&&<SelectItem value={item.productId}>Produto indisponível</SelectItem>}
            {active.map(product=><SelectItem key={product.id} value={product.id}
              disabled={product.stockAvailable===false||product.stockAvailable===0||items.some((line,i)=>i!==index&&line.productId===product.id)}>{product.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <Input aria-label={"Quantidade do item "+(index+1)} type="number" min={1} max={99} value={item.quantity}
            onChange={event=>setItems(old=>old.map((line,i)=>i===index?{...line,quantity:Number(event.target.value)}:line))}/>
          <Button variant="outline" onClick={()=>setItems(old=>old.filter((_,i)=>i!==index))}>Retirar</Button>
        </div>
        <label className="block space-y-1 text-xs text-muted-foreground">Observação
          <Input aria-label={"Observação do item "+(index+1)} maxLength={160} value={item.note??""}
            onChange={event=>{
              const note=event.target.value
              setItems(old=>old.map((line,i)=>i===index?{...line,note}:line))
            }}/>
        </label>
      </div>)}
      {nextProduct&&items.length<30&&<Button variant="outline"
        onClick={()=>setItems(old=>[...old,{productId:nextProduct.id,quantity:1}])}>Adicionar item</Button>}
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={onClose}>Voltar</Button>
        <Button disabled={!valid||busy} onClick={()=>onSave(items.map(({productId,quantity,note})=>({
          productId,quantity,...(note?.trim()&&{note:note.trim()}),
        })))}>Salvar correção</Button>
      </div>
    </DialogContent>
  </Dialog>
}
