import { flushSync } from "react-dom"
import { FoodEmptyArtwork } from "./food-artwork"
import { useEffect, useRef, useState, type CSSProperties } from "react"
import { AlertTriangle, FileText, Printer } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { brl, foodClient, stationLabel, type FoodPrintStation, type FoodReceipt, type FoodPrintJob, type FoodSnapshot } from "@/lib/api/food"

type Props={companyId:string;data:FoodSnapshot;disabled:boolean;onChanged:()=>Promise<void>}
export function FoodOwnerPrint({companyId,data,disabled,onChanged}:Props){
  const [page,setPage]=useState(1)
  const [queue,setQueue]=useState<{jobs:FoodPrintJob[];page:number;hasMore:boolean}|null>(null)
  const [loadingQueue,setLoadingQueue]=useState(true)
  const [station,setStation]=useState("all")
  const [reviewOnly,setReviewOnly]=useState(false)
  const [productId,setProductId]=useState("")
  const [productStation,setProductStation]=useState<FoodPrintStation>("kitchen")
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  const [error,setError]=useState("")
  const [receipt,setReceipt]=useState<FoodReceipt|null>(null)
  const [jobId,setJobId]=useState("")
  const [retryId,setRetryId]=useState<string|null>(null)
  const [acknowledgeId,setAcknowledgeId]=useState<string|null>(null)
  const [paper,setPaper]=useState<58|80>(data.printer?.paperWidthMm??80)
  const [printingAttempted,setPrintingAttempted]=useState(false)
  const [canStart,setCanStart]=useState(false)
  const [canResolve,setCanResolve]=useState(false)
  const printSheet=useRef<HTMLDivElement>(null)
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let live=true
    foodClient.printQueue(companyId,station,reviewOnly,page)
      .then(result=>{if(live)setQueue(result)})
      .catch(reason=>{if(live){setQueue(null);setError(reason instanceof Error?reason.message:"Fila indisponível.")}})
      .finally(()=>{if(live)setLoadingQueue(false)})
    return()=>{live=false}
  },[companyId,station,reviewOnly,page,revision,data.printJobs])
  async function run(work:()=>Promise<unknown>,after?:()=>void){
    if(lock.current)return
    lock.current=true
    setBusy(true);setError("")
    try{await work();after?.();setRevision(value=>value+1);await onChanged()}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível consultar a impressão.")}
    finally{setBusy(false);lock.current=false}
  }
  async function open(job:string,claim:boolean){
    await run(async()=>{
      if(claim)await foodClient.printAction(companyId,job,"claim")
      const result=await foodClient.printPayload(companyId,job)
      setJobId(job);setReceipt(result.receipt);setPrintingAttempted(false)
      setCanStart(result.job.canStart);setCanResolve(result.job.canResolve)
    })
  }
  function startPrint(){
    if(!jobId||!canStart||printingAttempted||disabled)return
    void run(async()=>{
      const result=await foodClient.printAction(companyId,jobId,"start")
      if(result.printJob.started!==true||!result.receipt){
        setCanStart(false);setCanResolve(false)
        await onChanged()
        throw new Error("A reserva de impressão venceu. Revise a fila e confira o papel.")
      }
      setCanStart(false)
      const latestReceipt=result.receipt
      flushSync(()=>{setReceipt(latestReceipt);setPrintingAttempted(true)})
      const sheet=printSheet.current
      if(!sheet)return
      sheet.setAttribute("data-food-print-authorized","")
      try{window.print()}
      finally{sheet.removeAttribute("data-food-print-authorized")}
    })
  }
  function finish(action:"confirm"|"fail"){
    if(!jobId||!canResolve||disabled)return
    void run(async()=>{
      const result=await foodClient.printAction(companyId,jobId,action)
      if(result.printJob.status!==(action==="confirm"?"confirmed":"failed"))
        throw new Error("O estado da impressão está incerto. Confira a fila e o papel antes de repetir.")
    },()=>{
      setReceipt(null);setJobId("");setPrintingAttempted(false)
    })
  }
  const jobs=queue?.jobs??[]
  return <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
    <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Printer className="size-4 text-muted-foreground"/> Fila de comandas</CardTitle></CardHeader>
      <CardContent data-food-group className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Select value={station} onValueChange={value=>{setLoadingQueue(true);setPage(1);setStation(value)}}>
            <SelectTrigger aria-label="Setor da fila"><SelectValue/></SelectTrigger>
            <SelectContent><SelectItem value="all">Todos os setores</SelectItem><SelectItem value="kitchen">Cozinha</SelectItem><SelectItem value="bar">Bar</SelectItem></SelectContent>
          </Select>
          <Button size="sm" variant={reviewOnly?"default":"outline"} aria-pressed={reviewOnly}
            onClick={()=>{setLoadingQueue(true);setPage(1);setReviewOnly(value=>!value)}}>Aguardando conferência</Button>
        </div>
        {loadingQueue?<p role="status" className="text-sm text-muted-foreground">Consultando fila…</p>:jobs.length===0?<FoodEmptyArtwork kind="print" heading="Fila de impressão vazia" description="As próximas comandas serão exibidas neste espaço."/>:
          jobs.map(job=><div data-food-row key={job.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white p-3.5">
            <div><p className="text-sm font-medium">{job.customerName}</p>
              <p className="mt-1 text-xs text-muted-foreground">{stationLabel[job.station]} · {new Date(job.createdAt).toLocaleString("pt-BR")} · {job.attempts} tentativa(s)</p></div>
            <div data-food-wrap className="flex items-center gap-2">
              <Badge variant={job.status==="confirmed"?"success":job.status==="uncertain"||job.status==="failed"?"destructive":"secondary"}>
                {job.lastError==="ORDER_CANCELLED"?"Pedido cancelado":job.status==="queued"?"Pendente":job.status==="claimed"?"Em impressão":job.status==="confirmed"?"Confirmada":job.status==="uncertain"?"Conferir papel":"Falhou"}
              </Badge>
              {job.status==="queued"&&<Button size="sm" disabled={disabled||busy} onClick={()=>void open(job.id,true)}>Imprimir</Button>}
              {job.status==="claimed"&&<Button size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void open(job.id,false)}>Conferir</Button>}
              {job.status==="claimed"&&job.leaseUntil!==null&&job.leaseUntil<Date.now()&&
                <Button size="sm" variant="outline" disabled={disabled||busy}
                  onClick={()=>void run(()=>foodClient.printAction(companyId,job.id,"review"))}>Marcar incerta</Button>}
              {job.status==="uncertain"&&<Button size="sm" variant="outline" disabled={disabled||busy}
                onClick={()=>setAcknowledgeId(job.id)}>Saiu no papel</Button>}
              {["failed","uncertain"].includes(job.status)&&job.lastError!=="ORDER_CANCELLED"&&<Button size="sm" variant="outline" disabled={disabled||busy} onClick={()=>setRetryId(job.id)}>Reimprimir</Button>}
            </div>
          </div>)}
        {queue&&(queue.page>1||queue.hasMore)&&<nav aria-label="Paginação da fila" className="flex justify-between gap-2">
          <Button size="sm" variant="outline" disabled={loadingQueue||queue.page===1}
            onClick={()=>{setLoadingQueue(true);setPage(queue.page-1)}}>Anterior</Button>
          <Button size="sm" variant="outline" disabled={loadingQueue||!queue.hasMore}
            onClick={()=>{setLoadingQueue(true);setPage(queue.page+1)}}>Próxima</Button>
        </nav>}
      </CardContent>
    </Card>
    <div className="space-y-4">
      <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none"><CardHeader><CardTitle className="text-sm">Impressora</CardTitle></CardHeader><CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Selecione a largura de papel e escolha a impressora pelo diálogo do sistema. Nenhum modelo é presumido.</p>
        <Select value={String(paper)} onValueChange={value=>setPaper(Number(value) as 58|80)}>
          <SelectTrigger aria-label="Largura do papel"><SelectValue/></SelectTrigger><SelectContent>
            <SelectItem value="58">58 mm</SelectItem><SelectItem value="80">80 mm</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" className="w-full" disabled={disabled||busy} onClick={()=>void run(()=>foodClient.printer(companyId,paper))}>Salvar preferência</Button>
        <p className="text-xs text-muted-foreground">O navegador não consegue garantir que o papel saiu. Por isso, cada impressão exige confirmação manual e mantém logs.</p>
      </CardContent></Card>
      <Card className="gap-4 rounded-xl border-border/70 bg-white shadow-none">
        <CardHeader><CardTitle className="text-sm">Setor por produto</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Select value={productId} onValueChange={id=>{
            setProductId(id);setProductStation(data.products.find(product=>product.id===id)?.station??"kitchen")
          }}>
            <SelectTrigger aria-label="Produto para impressão"><SelectValue placeholder="Escolha o produto"/></SelectTrigger>
            <SelectContent>{data.products.map(product=><SelectItem key={product.id} value={product.id}>
              {product.name} · {stationLabel[product.station]}
            </SelectItem>)}</SelectContent>
          </Select>
          <Select value={productStation} onValueChange={value=>setProductStation(value as FoodPrintStation)}>
            <SelectTrigger aria-label="Setor do produto"><SelectValue/></SelectTrigger>
            <SelectContent><SelectItem value="kitchen">Cozinha</SelectItem><SelectItem value="bar">Bar</SelectItem></SelectContent>
          </Select>
          <Button variant="outline" className="w-full" disabled={disabled||busy||!productId}
            onClick={()=>void run(()=>foodClient.printStation(companyId,productId,productStation))}>Salvar setor</Button>
        </CardContent>
      </Card>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <span className="inline-flex items-center gap-2 font-semibold"><AlertTriangle className="size-4"/> Documento não fiscal</span>
        <p className="mt-2 leading-relaxed">Impressões de cozinha não emitem NFC-e. A integração fiscal deve ser configurada e homologada antes de emitir notas.</p>
      </div>
    </div>
    {!receipt&&error&&<p role="alert" className="text-sm text-destructive xl:col-span-2">{error}</p>}
    <Dialog open={Boolean(receipt)} onOpenChange={open=>{if(!open&&!busy){setReceipt(null);setJobId("")}}}>
      <DialogContent className="max-w-lg gap-4 overflow-y-auto p-5" style={{maxHeight:"90svh"}}>
        <DialogTitle className="flex items-center gap-2"><FileText className="size-5"/> Conferir comanda</DialogTitle>
        <DialogDescription>Confira cliente, mesa e itens antes de imprimir. Confirme o resultado físico depois.</DialogDescription>
        {receipt&&<div ref={printSheet} data-food-print-sheet className="mx-auto w-full max-w-sm space-y-2 bg-white p-4 font-mono text-[12px] text-black" style={{"--food-paper-width":receipt.paperWidthMm+"mm"} as CSSProperties}>
          <p className="text-center text-[14px] font-bold">{receipt.companyName}</p>
          <p className="border-y border-dashed py-2 text-center font-bold">{receipt.heading} · {stationLabel[receipt.station]}</p>
          <p>Pedido: {receipt.orderId.slice(0,8).toUpperCase()}</p>
          <p>{new Date(receipt.createdAt).toLocaleString("pt-BR")}</p>
          <p>Cliente: {receipt.customerName}</p>
          {receipt.tableNumber!==null&&<p>Mesa: {receipt.tableNumber}</p>}
          {receipt.channel==="delivery"&&<p>Entrega: {receipt.deliveryAddress}</p>}
          <div className="border-t border-dashed pt-2">{receipt.items.map((item,index)=><div key={index} className="flex justify-between gap-4 py-1">
            <span>{item.quantity}× {item.name}{item.note&&<span className="block break-words">{item.note}</span>}</span><span>{brl(item.quantity*item.unit_price_cents)}</span>
          </div>)}</div>
          {receipt.deliveryFeeCents>0&&<p>Taxa de entrega: {brl(receipt.deliveryFeeCents)}</p>}
          <div className="flex justify-between border-t border-dashed pt-2 font-bold"><span>Total</span><span>{brl(receipt.totalCents)}</span></div>
          <p className="pt-2 text-center text-[10px]">NÃO É NOTA FISCAL · DOCUMENTO INTERNO</p>
        </div>}
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        {canStart&&<Button className="w-full" disabled={disabled||busy} onClick={startPrint}><Printer className="size-4"/> Abrir impressão do sistema</Button>}
        <p className="text-[11px] text-muted-foreground">Se o navegador for fechado ou a impressão ficar incerta, o responsável precisa revisar o log antes de tentar de novo.</p>
        {canResolve&&<div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={disabled||busy} onClick={()=>finish("fail")}>Não imprimiu</Button><Button disabled={disabled||busy||!printingAttempted} onClick={()=>finish("confirm")}>Saiu no papel</Button></div>}
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(acknowledgeId)} onOpenChange={open=>{if(!open&&!busy)setAcknowledgeId(null)}}>
      <DialogContent className="gap-3"><DialogTitle>Confirmar papel de impressão incerta?</DialogTitle>
        <DialogDescription>Confira a via física, número do pedido, cliente e itens. Somente confirme quando tiver certeza de que a comanda já saiu. Isso evita uma reimpressão duplicada e registra seu usuário.</DialogDescription>
        <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setAcknowledgeId(null)}>Voltar</Button>
          <Button disabled={busy} onClick={()=>{if(acknowledgeId)void run(()=>foodClient.printAction(companyId,acknowledgeId,"acknowledge"),()=>setAcknowledgeId(null))}}>Conferi a via física</Button></div>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(retryId)} onOpenChange={open=>{if(!open&&!busy)setRetryId(null)}}>
      <DialogContent className="gap-3"><DialogTitle>Reimprimir com segurança?</DialogTitle>
        <DialogDescription>Confira primeiro a impressora. Se ela imprimiu a comanda anterior, uma nova tentativa produzirá duas vias. A decisão será registrada.</DialogDescription>
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={()=>setRetryId(null)}>Cancelar</Button>
          <Button disabled={busy} onClick={()=>{if(retryId)void run(()=>foodClient.printAction(companyId,retryId,"retry"),()=>setRetryId(null))}}>Autorizar nova tentativa</Button></div>
      </DialogContent>
    </Dialog>
  </div>
}
