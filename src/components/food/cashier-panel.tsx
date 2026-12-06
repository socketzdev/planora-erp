import { FoodSplitDialog } from "./check-split"
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { AlertCircle, Banknote, CheckCircle2, CreditCard, History, Plus, RefreshCw, ShieldCheck, Wallet } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { brl, foodClient, type FoodCashRegister } from "@/lib/api/food"
import { useFoodEvents } from "@/lib/food/use-food-events"
import { RegisterAccounts, RegisterHistory, RegisterMovements, RegisterSummary } from "./cashier-panels"

type Props={companyId:string;companyName:string;role:"owner"|"manager"|"cashier"}
type Action={title:string;detail:string;run:()=>Promise<unknown>}
type Tab="payments"|"cash"|"history"

function parseBRL(raw:string):number|null {
  const match=/^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(raw.trim())
  if(!match)return null
  const cents=Number(match[1])*100+Number((match[2]??"").padEnd(2,"0"))
  return Number.isSafeInteger(cents)&&cents<=1000000000?cents:null
}
function amountInput(cents:number){
  return Math.floor(cents/100)+","+String(cents%100).padStart(2,"0")
}

export function FoodCashierPanel({companyId,companyName,role}:Props){
  const [data,setData]=useState<FoodCashRegister|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  const [tab,setTab]=useState<Tab>("payments")
  const [action,setAction]=useState<Action|null>(null)
  const [shareId,setShareId]=useState("")
  const [editingSplit,setEditingSplit]=useState(false)
  const [selected,setSelected]=useState("")
  const [amount,setAmount]=useState("")
  const [method,setMethod]=useState<"cash"|"pix"|"card">("cash")
  const [reference,setReference]=useState("")
  const [opening,setOpening]=useState("0,00")
  const [counted,setCounted]=useState("")
  const [movementDirection,setMovementDirection]=useState<"in"|"out">("out")
  const [movementAmount,setMovementAmount]=useState("")
  const [movementReason,setMovementReason]=useState("")
  const [voidId,setVoidId]=useState<string|null>(null)
  const [voidReason,setVoidReason]=useState("")
  const [notice,setNotice]=useState("")
  const canCorrect=role==="owner"||role==="manager"

  const refresh=useCallback(async()=>{
    setLoading(true)
    try{
      const result=await foodClient.register(companyId)
      setData(result.register);setError("")
    }catch(reason){
      setData(null)
      setError(reason instanceof Error?reason.message:"Não foi possível carregar o caixa.")
    }finally{setLoading(false)}
  },[companyId])
  useEffect(()=>{void refresh()},[refresh])
  const liveRefreshTimer=useRef<number|undefined>(undefined)
  useFoodEvents(companyId,{
    onEvent:()=>{
      window.clearTimeout(liveRefreshTimer.current)
      liveRefreshTimer.current=window.setTimeout(()=>{void refresh()},500)
    },
    onResync:()=>{void refresh()},
  })
  useEffect(()=>()=>window.clearTimeout(liveRefreshTimer.current),[])

  const accounts=[...(data?.checks??[]),...(data?.deliveries??[]),...(data?.counterOrders??[])].filter(item=>item.remainingCents>0)
  const current=accounts.find(item=>item.targetType+":"+item.targetId===selected)??null
  const shares=current?.shares?.filter(share=>share.remainingCents>0)??[]
  const share=shares.find(item=>item.id===shareId)
  const paymentLimit=share?.remainingCents??current?.remainingCents??0
  const open=data?.shift??null
  const writable=Boolean(data?.canWrite && open && !busy)

  function choose(key:string){
    setShareId("");setSelected(key)
    const account=accounts.find(item=>item.targetType+":"+item.targetId===key)
    if(account)setAmount(account.shares?.length?"":amountInput(account.remainingCents))
  }
  function ask(title:string,detail:string,run:()=>Promise<unknown>){
    if(lock.current)return
    setAction({title,detail,run})
  }
  async function confirmAction(){
    if(!action||lock.current)return
    lock.current=true
    setBusy(true);setError("")
    try{
      await action.run()
      setAction(null)
      setNotice("Registro salvo com identificação do operador e horário.")
      await refresh()
    }catch(reason){
      setError(reason instanceof Error?reason.message:"A operação não foi confirmada. Confira o histórico antes de repetir.")
    }finally{setBusy(false);lock.current=false}
  }
  function openShift(event:FormEvent){
    event.preventDefault()
    const cents=parseBRL(opening)
    if(cents===null){setError("Informe um valor de abertura válido.");return}
    const key=crypto.randomUUID()
    ask("Abrir turno de caixa?","Fundo de troco inicial: "+brl(cents)+". Somente um turno pode ficar aberto por restaurante.",
      ()=>foodClient.openShift(companyId,cents,key))
  }
  function closeShift(event:FormEvent){
    event.preventDefault()
    if(!open)return
    const cents=parseBRL(counted)
    if(cents===null){setError("Informe quanto dinheiro foi contado fisicamente.");return}
    const diff=cents-open.expectedCashCents
    const key=crypto.randomUUID()
    ask("Conferir e encerrar turno","Esperado: "+brl(open.expectedCashCents)+". Contado: "+brl(cents)+
      ". Diferença: "+brl(diff)+". Após encerrar, o histórico deste turno não poderá ser corrigido.",
      ()=>foodClient.closeShift(companyId,open.id,cents,key))
  }
  function submitPayment(event:FormEvent){
    event.preventDefault()
    if(!current||!writable||(shares.length>0&&!share))return
    const cents=parseBRL(amount)
    if(cents===null||cents<=0||cents>paymentLimit){
      setError("Digite um valor acima de zero e até o saldo restante da conta.");return
    }
    if(reference&&reference.trim().length<3){setError("A referência deve ter pelo menos 3 caracteres.");return}
    const key=crypto.randomUUID()
    const title="Confirmar recebimento?"
    const detail=(current.guestName??current.customerName??"Cliente")+" · "+
      (share?share.label+" · ":"")+brl(cents)+" · "+(method==="cash"?"Dinheiro":method==="pix"?"Pix externo":"Cartão externo")+
      ". Você confirma manualmente o recebimento, não a autorização bancária."
    ask(title,detail,async()=>{
      await foodClient.recordPayment(companyId,{
        idempotencyKey:key,targetType:current.targetType,targetId:current.targetId,
        method,amountCents:cents,confirmed:true,
        ...(share&&{shareId:share.id}),
        ...(reference.trim()?{externalReference:reference.trim()}:{})
      })
      setReference("");setAmount("")
    })
  }
  function submitMovement(event:FormEvent){
    event.preventDefault()
    if(!writable)return
    const cents=parseBRL(movementAmount)
    if(cents===null||cents<=0||movementReason.trim().length<4){setError("Informe valor e motivo da movimentação.");return}
    const key=crypto.randomUUID()
    ask(movementDirection==="in"?"Confirmar entrada de dinheiro":"Confirmar saída de dinheiro",
      brl(cents)+" · "+movementReason.trim()+". O valor será lançado na conferência do turno.",
      async()=>{
        await foodClient.cashMovement(companyId,movementDirection,cents,movementReason.trim(),key)
        setMovementAmount("");setMovementReason("")
      })
  }
  function submitVoid(event:FormEvent){
    event.preventDefault()
    if(!voidId||!canCorrect||voidReason.trim().length<8)return
    const id=voidId, reason=voidReason.trim(), key=crypto.randomUUID()
    setVoidId(null)
    ask("Anular lançamento?","Motivo: "+reason+". O registro original permanece no histórico. Nenhum dinheiro será devolvido automaticamente.",
      ()=>foodClient.voidPayment(companyId,id,reason,key))
  }

  return <section aria-label="Caixa do restaurante" data-planora-food-cashier={role === "cashier" ? "standalone" : "embedded"} className={"mx-auto w-full space-y-5 "+(role==="cashier"?"max-w-[1100px] px-4 pb-28 pt-7 sm:px-7 lg:pt-9":"max-w-full px-0 pb-5 pt-0")}>
    {role==="cashier"?<div data-food-page-header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 data-food-title className="text-[26px] font-semibold tracking-tight">Caixa</h1>
        <p data-food-subtitle className="mt-1 text-[13px] text-muted-foreground">{companyName}</p>
      </div>
      <Button data-food-refresh variant="outline" size="sm" className="h-9 rounded-lg shadow-xs"
        aria-label="Atualizar caixa" onClick={()=>void refresh()} disabled={loading}>
        <RefreshCw className="size-4" aria-hidden="true"/> Atualizar
      </Button>
    </div>:<div data-food-page-header className="flex items-center justify-end">
      <Button data-food-refresh variant="outline" size="sm" className="h-9 rounded-lg shadow-xs"
        aria-label="Atualizar caixa" onClick={()=>void refresh()} disabled={loading}>
        <RefreshCw className="size-4" aria-hidden="true"/> Atualizar caixa
      </Button>
    </div>}
    {error&&<p role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertCircle className="size-4"/>{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-emerald-100 bg-accent p-3 text-xs text-accent-foreground">{notice}</p>}
    {loading&&!data?<p role="status" className="py-8 text-sm text-muted-foreground">Consultando caixa...</p>:data&&<>
      {!data.canWrite&&<p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">A licença está inativa. O histórico continua disponível, mas novos lançamentos estão bloqueados.</p>}
      <RegisterSummary data={data}/>
      <div className="rounded-2xl border border-border/70 bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mr-1 inline size-4 text-primary"/> O sistema registra o que o operador declarou ter recebido. Pix e cartão não são confirmados automaticamente por bancos ou adquirentes. Nenhum lançamento emite nota fiscal.
      </div>
      {!open?<Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="text-base">Abrir caixa</CardTitle></CardHeader>
        <CardContent><form onSubmit={openShift} className="flex max-w-md flex-wrap items-end gap-3">
          <label className="min-w-40 flex-1 space-y-1 text-xs font-medium">Fundo inicial em dinheiro (R$)
            <Input className="mt-1" inputMode="decimal" value={opening} onChange={e=>setOpening(e.target.value)} required/>
          </label>
          <Button type="submit" disabled={!data.canWrite||busy}><Plus className="size-4"/> Abrir turno</Button>
        </form></CardContent>
      </Card>:<Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5"><span className="flex size-10 items-center justify-center rounded-xl bg-accent text-primary"><Wallet className="size-5"/></span>
          <div><p className="text-sm font-semibold">Turno aberto</p><p className="text-xs text-muted-foreground">Desde {new Date(open.openedAt).toLocaleString("pt-BR")}</p></div></div>
        <Badge variant="success"><CheckCircle2 className="size-3"/> Recebimento habilitado</Badge>
      </CardContent></Card>}
      <Tabs value={tab} onValueChange={value=>setTab(value as Tab)} className="space-y-4">
        <TabsList data-food-segments aria-label="Seções do caixa" className="h-auto w-full justify-start gap-1 rounded-lg bg-muted p-1 sm:w-fit">
          {([{id:"payments",label:"Recebimentos",icon:CreditCard},{id:"cash",label:"Dinheiro",icon:Banknote},{id:"history",label:"Histórico",icon:History}] as const).map(item=>
            <TabsTrigger key={item.id} value={item.id} disabled={loading||busy}
              className="h-9 min-w-0 flex-1 gap-2 rounded-md px-2 text-[12px] sm:flex-none sm:px-4">
              <item.icon aria-hidden="true" className="size-4"/>{item.label}
            </TabsTrigger>)}
        </TabsList>
        <TabsContent value="payments" className="mt-0 grid gap-4 lg:grid-cols-[1fr_330px]">
        <RegisterAccounts data={data} selected={selected} onSelect={choose}/>
        <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Registrar recebimento</CardTitle></CardHeader>
          <CardContent><form className="space-y-4" onSubmit={submitPayment}>
            <div className="space-y-1 text-xs text-muted-foreground">
              {current?<><p className="font-semibold text-foreground">{current.guestName??current.customerName}</p><p>Saldo a receber: {brl(current.remainingCents)}</p></>:
                <p>Selecione uma conta pendente à esquerda.</p>}
            </div>
            {current?.targetType==="check"&&current.paidCents===0&&<Button type="button" variant="outline"
              disabled={!data?.canWrite||busy} onClick={()=>setEditingSplit(true)}>{current.shares?.length?"Editar divisão":"Dividir conta"}</Button>}
            {shares.length>0&&<label className="block space-y-1 text-xs font-medium">Parte da conta
              <Select value={shareId} onValueChange={id=>{
                setShareId(id);const value=shares.find(item=>item.id===id);if(value)setAmount(amountInput(value.remainingCents))
              }}>
                <SelectTrigger aria-label="Parte da conta"><SelectValue placeholder="Selecione uma parte"/></SelectTrigger>
                <SelectContent>{shares.map(item=><SelectItem key={item.id} value={item.id}>{item.label} · {brl(item.remainingCents)}</SelectItem>)}</SelectContent>
              </Select>
            </label>}
            <label className="block space-y-1 text-xs font-medium">Valor recebido (R$)
              <Input className="mt-1" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0,00" required/>
            </label>
            <label className="block space-y-1 text-xs font-medium">Forma de pagamento
              <Select value={method} onValueChange={value=>setMethod(value as "cash"|"pix"|"card")}>
                <SelectTrigger className="mt-1"><SelectValue/></SelectTrigger>
                <SelectContent><SelectItem value="cash">Dinheiro</SelectItem><SelectItem value="pix">Pix externo</SelectItem><SelectItem value="card">Cartão externo</SelectItem></SelectContent>
              </Select>
            </label>
            {method!=="cash"&&<label className="block space-y-1 text-xs font-medium">Referência externa (opcional)
              <Input className="mt-1" maxLength={100} value={reference} placeholder="ID do comprovante" onChange={e=>setReference(e.target.value)}/>
            </label>}
            <Button className="min-h-11 w-full" type="submit" disabled={!current||!writable||(shares.length>0&&!share)}><CheckCircle2 className="size-4"/> Revisar recebimento</Button>
          </form></CardContent>
        </Card>
      </TabsContent>
        <TabsContent value="cash" className="mt-0 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <RegisterMovements data={data}/>
        <div className="space-y-4">
          <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Entrada ou retirada de dinheiro</CardTitle></CardHeader>
            <CardContent><form className="space-y-3" onSubmit={submitMovement}>
              <Select value={movementDirection} onValueChange={value=>setMovementDirection(value as "in"|"out")}>
                <SelectTrigger aria-label="Tipo de movimentação"><SelectValue/></SelectTrigger>
                <SelectContent><SelectItem value="in">Entrada</SelectItem><SelectItem value="out">Saída</SelectItem></SelectContent>
              </Select>
              <Input inputMode="decimal" aria-label="Valor em reais" placeholder="0,00" value={movementAmount} onChange={e=>setMovementAmount(e.target.value)} required/>
              <Input aria-label="Motivo" maxLength={120} placeholder="Motivo da movimentação" value={movementReason} onChange={e=>setMovementReason(e.target.value)} required/>
              <Button className="w-full" disabled={!writable} type="submit">Revisar lançamento</Button>
            </form></CardContent>
          </Card>
          {open&&<Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Fechar turno</CardTitle></CardHeader>
            <CardContent><form className="space-y-3" onSubmit={closeShift}>
              <p className="text-xs text-muted-foreground">Dinheiro esperado: <strong className="text-foreground">{brl(open.expectedCashCents)}</strong></p>
              <label className="block space-y-1 text-xs font-medium">Valor contado fisicamente (R$)
                <Input className="mt-1" inputMode="decimal" placeholder="0,00" value={counted} onChange={e=>setCounted(e.target.value)} required/>
              </label>
              <Button type="submit" variant="outline" className="w-full" disabled={!writable}>Conferir fechamento</Button>
            </form></CardContent></Card>}
        </div>
      </TabsContent>
        <TabsContent value="history" className="mt-0">
          <RegisterHistory data={data} allowVoid={canCorrect} onVoid={id=>{setVoidReason("");setVoidId(id)}}/>
        </TabsContent>
      </Tabs>
    </>}
    {editingSplit&&current?.targetType==="check"&&<FoodSplitDialog key={current.targetId} companyId={companyId} account={current}
      onClose={()=>setEditingSplit(false)} onChanged={async()=>{setShareId("");setAmount("");await refresh()}}/>}
    <Dialog open={Boolean(action)} onOpenChange={value=>{if(!value&&!busy)setAction(null)}}>
      <DialogContent className="max-w-sm gap-4"><ShieldCheck className="size-6 text-primary"/>
        <DialogTitle>{action?.title}</DialogTitle><DialogDescription className="leading-relaxed">{action?.detail}</DialogDescription>
        <div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={busy} onClick={()=>setAction(null)}>Voltar</Button>
          <Button disabled={busy} onClick={()=>void confirmAction()}>Confirmar</Button></div>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(voidId)} onOpenChange={value=>{if(!value&&!busy)setVoidId(null)}}>
      <DialogContent className="max-w-sm gap-4"><DialogTitle>Corrigir lançamento</DialogTitle>
        <DialogDescription>O lançamento permanece na auditoria. Corrigir não envia estorno ao banco, à maquininha ou ao cliente.</DialogDescription>
        <form className="space-y-3" onSubmit={submitVoid}>
          <Input aria-label="Motivo da anulação" maxLength={120} value={voidReason} onChange={e=>setVoidReason(e.target.value)} placeholder="Explique a correção" required/>
          <Button className="w-full" disabled={busy||voidReason.trim().length<8}>Revisar anulação</Button>
        </form>
      </DialogContent>
    </Dialog>
  </section>
}
