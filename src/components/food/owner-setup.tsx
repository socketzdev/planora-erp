import { useRef, useState, type FormEvent } from "react"
import { PackageOpen, Plus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { brl, foodClient, type FoodSnapshot } from "@/lib/api/food"

type Props={companyId:string;data:FoodSnapshot;disabled:boolean;onChanged:()=>Promise<void>}

export function FoodOwnerCatalog({companyId,data,disabled,onChanged}:Props){
  const [categoryName,setCategoryName]=useState("")
  const [categoryId,setCategoryId]=useState("")
  const [filter,setFilter]=useState("all")
  const [productName,setProductName]=useState("")
  const [price,setPrice]=useState("")
  const [categoryOpen,setCategoryOpen]=useState(false)
  const [productOpen,setProductOpen]=useState(false)
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  const [error,setError]=useState("")
  const target=data.categories.find(x=>x.id===categoryId)?.id??data.categories[0]?.id??""
  const visible=data.products.filter(product=>filter==="all"||product.categoryId===filter)
  const categories=new Map(data.categories.map(item=>[item.id,item.name]))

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
    if(!categoryName.trim()||disabled)return
    void run(()=>foodClient.category(companyId,categoryName.trim()),()=>{
      setCategoryName("");setCategoryOpen(false)
    })
  }
  const addProduct=(event:FormEvent)=>{
    event.preventDefault()
    if(disabled)return
    const cents=Math.round(Number(price.replace(",","."))*100)
    if(!target||!productName.trim()||!Number.isSafeInteger(cents)||cents<=0){
      setError("Informe categoria, nome e preço válido.");return
    }
    void run(()=>foodClient.product(companyId,target,productName.trim(),cents),()=>{
      setProductName("");setPrice("");setProductOpen(false)
    })
  }

  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold">Itens cadastrados</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{data.products.length} produto(s) em {data.categories.length} categoria(s)</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Sheet open={categoryOpen} onOpenChange={value=>{setCategoryOpen(value);setError("")}}>
          <SheetTrigger asChild>
            <Button size="sm" variant="outline" className="h-9 rounded-lg" disabled={disabled}>Categorias</Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-md">
            <SheetHeader className="px-0 pt-4">
              <SheetTitle>Categorias</SheetTitle>
              <SheetDescription>Organização do cardápio</SheetDescription>
            </SheetHeader>
            <form onSubmit={addCategory} className="space-y-3">
              <Label htmlFor="food-category-name">Nome da categoria</Label>
              <div className="flex gap-2">
                <Input id="food-category-name" aria-label="Nome da categoria" placeholder="Ex.: Bebidas"
                  maxLength={60} value={categoryName} onChange={e=>setCategoryName(e.target.value)} required/>
                <Button type="submit" size="icon" disabled={disabled||busy||!categoryName.trim()} aria-label="Adicionar categoria">
                  <Plus className="size-4"/>
                </Button>
              </div>
            </form>
            {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="divide-y divide-border rounded-lg border">
              {data.categories.length===0?<p className="p-4 text-sm text-muted-foreground">Nenhuma categoria.</p>:
                data.categories.map(category=><div key={category.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <span className="truncate font-medium">{category.name}</span>
                  <Badge variant="secondary">{data.products.filter(product=>product.categoryId===category.id).length} itens</Badge>
                </div>)}
            </div>
          </SheetContent>
        </Sheet>
        <Sheet open={productOpen} onOpenChange={value=>{setProductOpen(value);setError("")}}>
          <SheetTrigger asChild>
            <Button size="sm" className="h-9 rounded-lg" disabled={disabled||!data.categories.length}>
              <Plus className="size-4"/> Novo produto
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-md">
            <SheetHeader className="px-0 pt-4">
              <SheetTitle>Novo produto</SheetTitle>
              <SheetDescription>Adicione um item ao cardápio</SheetDescription>
            </SheetHeader>
            <form onSubmit={addProduct} className="space-y-5">
              <div className="space-y-2">
                <Label>Categoria</Label>
                <Select value={target} onValueChange={setCategoryId} disabled={!data.categories.length||disabled||busy}>
                  <SelectTrigger aria-label="Categoria do produto" className="w-full"><SelectValue placeholder="Escolher categoria"/></SelectTrigger>
                  <SelectContent>{data.categories.map(category=><SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="food-product-name">Nome</Label>
                <Input id="food-product-name" value={productName} maxLength={80} placeholder="Ex.: Suco natural"
                  onChange={e=>setProductName(e.target.value)} required/>
              </div>
              <div className="space-y-2">
                <Label htmlFor="food-product-price">Preço (R$)</Label>
                <Input id="food-product-price" inputMode="decimal" value={price} placeholder="12,90"
                  onChange={e=>setPrice(e.target.value)} required/>
              </div>
              {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" className="h-10 w-full rounded-lg" disabled={disabled||busy||!target}>
                {busy?"Salvando...":"Salvar produto"}
              </Button>
            </form>
          </SheetContent>
        </Sheet>
      </div>
    </div>
    <Card className="gap-0 rounded-xl border-border/70 py-0 shadow-none">
      <CardContent className="px-4 py-4 sm:px-5">
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger aria-label="Filtrar categoria" className="h-9 w-full max-w-56 rounded-lg"><SelectValue/></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as categorias</SelectItem>
            {data.categories.map(category=><SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </CardContent>
      {visible.length===0?<CardContent className="flex flex-col items-center gap-2 px-5 py-14 text-center">
        <PackageOpen className="size-7 text-muted-foreground/60" aria-hidden="true"/>
        <p className="text-sm font-medium">Nenhum produto encontrado</p>
        <p className="text-xs text-muted-foreground">{data.products.length===0?"Cadastre o primeiro produto.":"Escolha outra categoria."}</p>
      </CardContent>:<>
        <div className="divide-y divide-border/70 border-t sm:hidden">
          {visible.map(product=><div key={product.id} data-food-row className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="min-w-0"><p className="truncate text-[13px] font-medium">{product.name}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{categories.get(product.categoryId)??"Sem categoria"}</p></div>
            <div className="shrink-0 text-right"><p className="text-sm font-semibold tabular-nums">{brl(product.priceCents)}</p>
              <Badge variant={product.active?"success":"secondary"} className="mt-1">{product.active?"Ativo":"Inativo"}</Badge></div>
          </div>)}
        </div>
        <Table className="hidden sm:table">
          <TableHeader><TableRow className="bg-muted/35">
            <TableHead className="pl-5">Produto</TableHead><TableHead>Categoria</TableHead><TableHead className="text-right">Preço</TableHead><TableHead className="pr-5 text-right">Status</TableHead>
          </TableRow></TableHeader>
          <TableBody>{visible.map(product=><TableRow key={product.id} data-food-row>
            <TableCell className="pl-5 font-medium">{product.name}</TableCell>
            <TableCell className="text-muted-foreground">{categories.get(product.categoryId)??"Sem categoria"}</TableCell>
            <TableCell className="text-right font-medium tabular-nums">{brl(product.priceCents)}</TableCell>
            <TableCell className="pr-5 text-right"><Badge variant={product.active?"success":"secondary"}>{product.active?"Ativo":"Inativo"}</Badge></TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </>}
    </Card>
    {error&&!categoryOpen&&!productOpen&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>
}

export function FoodTableSetup({companyId,disabled,onChanged}:{companyId:string;disabled:boolean;onChanged:()=>Promise<void>}){
  const [number,setNumber]=useState("")
  const [open,setOpen]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  async function submit(event:FormEvent){
    event.preventDefault()
    if(disabled||busy)return
    const parsed=Number(number)
    if(!Number.isSafeInteger(parsed)||parsed<1||parsed>9999){setError("Informe um número válido de mesa.");return}
    setBusy(true);setError("")
    try{await foodClient.table(companyId,parsed);setNumber("");await onChanged();setOpen(false)}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível cadastrar a mesa.")}
    finally{setBusy(false)}
  }
  return <div className="flex justify-end">
    <Sheet open={open} onOpenChange={value=>{if(!busy){setOpen(value);setError("")}}}>
      <SheetTrigger asChild><Button size="sm" className="h-9 rounded-lg" disabled={disabled}>
        <Plus className="size-4"/> Nova mesa
      </Button></SheetTrigger>
      <SheetContent side="right" className="w-full max-w-full gap-4 overflow-y-auto p-6 sm:max-w-md">
        <SheetHeader className="px-0 pt-4"><SheetTitle>Nova mesa</SheetTitle>
          <SheetDescription>Cadastre uma mesa para atendimento.</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2"><Label htmlFor="food-table-number">Número da mesa</Label>
            <Input id="food-table-number" type="number" inputMode="numeric" min={1} max={9999}
              value={number} onChange={e=>setNumber(e.target.value)} placeholder="Ex.: 12" required/>
          </div>
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={disabled||busy||!number} className="h-10 w-full rounded-lg">
            {busy?"Salvando...":"Cadastrar mesa"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  </div>
}
