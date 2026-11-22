import { useRef, useState, type FormEvent } from "react"
import { Plus, UtensilsCrossed } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { brl, foodClient, type FoodSnapshot } from "@/lib/api/food"

type Props={companyId:string;data:FoodSnapshot;disabled:boolean;onChanged:()=>Promise<void>}
export function FoodOwnerCatalog({companyId,data,disabled,onChanged}:Props){
  const [categoryName,setCategoryName]=useState("")
  const [categoryId,setCategoryId]=useState("")
  const [productName,setProductName]=useState("")
  const [price,setPrice]=useState("")
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  const [error,setError]=useState("")
  const target=data.categories.find(x=>x.id===categoryId)?.id??data.categories[0]?.id??""
  async function run(work:()=>Promise<unknown>,finish:()=>void){
    if(lock.current)return
    lock.current=true
    setBusy(true);setError("")
    try{await work();finish();await onChanged()}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível salvar o cadastro.")}
    finally{setBusy(false);lock.current=false}
  }
  const addCategory=(event:FormEvent)=>{
    event.preventDefault()
    if(!categoryName.trim())return
    void run(()=>foodClient.category(companyId,categoryName),()=>setCategoryName(""))
  }
  const addProduct=(event:FormEvent)=>{
    event.preventDefault()
    const amount=Number(price.replace(",","."))
    const cents=Math.round(amount*100)
    if(!target||!productName.trim()||!Number.isSafeInteger(cents)||cents<=0){setError("Informe um item, uma categoria e um preço válido.");return}
    void run(()=>foodClient.product(companyId,target,productName,cents),()=>{setProductName("");setPrice("")})
  }
  return <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(260px,.85fr)_minmax(0,1.15fr)]">
    <div className="space-y-4">
      <Card className="gap-4 rounded-[20px] border-[#e6ece8] bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Categorias</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={addCategory} className="flex gap-2">
            <Input aria-label="Nome da categoria" placeholder="Ex.: Bebidas" maxLength={60} value={categoryName} onChange={e=>setCategoryName(e.target.value)}/>
            <Button type="submit" size="icon" className="size-9 rounded-xl" disabled={disabled||busy||!categoryName.trim()} aria-label="Adicionar categoria"><Plus className="size-4"/></Button>
          </form>
          {data.categories.length===0?<p className="text-xs text-muted-foreground">Crie uma categoria para organizar o cardápio.</p>:
            <div data-food-group className="space-y-2">{data.categories.map(item=><div data-food-row key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#edf1ed] bg-[#fafcfb] px-3.5 py-3 text-[13px]">
              <span>{item.name}</span><span className="text-xs text-muted-foreground">{data.products.filter(product=>product.categoryId===item.id).length} itens</span>
            </div>)}</div>}
        </CardContent>
      </Card>
      <Card className="gap-4 rounded-[20px] border-[#e6ece8] bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Adicionar produto</CardTitle></CardHeader><CardContent>
        <form onSubmit={addProduct} className="space-y-3">
          <label className="block space-y-1.5 text-xs font-medium">Categoria
            <Select value={target} onValueChange={setCategoryId} disabled={!data.categories.length||disabled||busy}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Categoria"/></SelectTrigger>
              <SelectContent>{data.categories.map(item=><SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="block space-y-1.5 text-xs font-medium">Nome
            <Input className="mt-1" value={productName} maxLength={80} placeholder="Ex.: Suco natural" onChange={e=>setProductName(e.target.value)} required/>
          </label>
          <label className="block space-y-1.5 text-xs font-medium">Preço (R$)
            <Input className="mt-1" inputMode="decimal" value={price} placeholder="12,90" onChange={e=>setPrice(e.target.value)} required/>
          </label>
          <Button type="submit" disabled={disabled||busy||!target} className="h-10 w-full rounded-xl">Salvar produto</Button>
        </form>
      </CardContent></Card>
    </div>
    <Card className="gap-4 rounded-[20px] border-[#e6ece8] bg-white shadow-none"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><UtensilsCrossed className="size-4 text-[#408a60]"/> Itens cadastrados</CardTitle></CardHeader>
      <CardContent data-food-group className="space-y-2">
        {data.products.length===0?<p className="py-8 text-center text-sm text-muted-foreground">O cardápio está vazio.</p>:
          data.products.map(item=><div data-food-row key={item.id} className="flex items-center justify-between gap-4 border-b border-[#eff2ef] py-3.5 last:border-0">
            <div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{data.categories.find(cat=>cat.id===item.categoryId)?.name??"Sem categoria"}</p></div>
            <span className="shrink-0 text-sm font-semibold">{brl(item.priceCents)}</span>
          </div>)}
      </CardContent>
    </Card>
    {error&&<p role="alert" className="text-sm text-destructive lg:col-span-2">{error}</p>}
  </div>
}

export function FoodTableSetup({companyId,disabled,onChanged}:{companyId:string;disabled:boolean;onChanged:()=>Promise<void>}){
  const [number,setNumber]=useState("")
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  async function submit(event:FormEvent){
    event.preventDefault()
    setBusy(true);setError("")
    try{
      await foodClient.table(companyId,Number(number))
      setNumber("")
      await onChanged()
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível cadastrar a mesa.")}
    finally{setBusy(false)}
  }
  return <Card className="gap-0 rounded-[20px] border-[#e6ece8] bg-white py-0 shadow-none"><CardContent className="p-4 sm:p-5"><form onSubmit={event=>void submit(event)} className="flex max-w-xl flex-wrap items-end gap-3">
    <label className="min-w-28 flex-1 space-y-1 text-xs font-medium">Nova mesa
      <Input type="number" inputMode="numeric" min={1} max={9999} value={number} onChange={e=>setNumber(e.target.value)} placeholder="Número" className="mt-1" required/>
    </label>
    <Button type="submit" className="h-10 rounded-xl" disabled={disabled||busy||!number}><Plus className="size-4"/> Adicionar</Button>
    {error&&<p role="alert" className="w-full text-xs text-destructive">{error}</p>}
  </form></CardContent></Card>
}
