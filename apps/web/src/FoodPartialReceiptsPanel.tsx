import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowCounterClockwise,CreditCard,CheckCircle,Warning} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import type {FoodCloseResult,FoodPaymentMethod} from './food-session-api.mjs';
import {requestSessionBill} from './food-session-api.mjs';
import {FoodPartialError,listFoodPartialReceipts,recordFoodPartialReceipt,reverseFoodPartialReceipt,
 type FoodPartialState} from './food-partial-api.mjs';
import {decimalBRLToCents} from './food-partial-money.mjs';
import {prepareFoodPendingPartial,clearFoodPendingPartial} from './food-pending-add.mjs';
import {money} from './FoodDashboardUI';
import './styles/food/partial-receipts.css';
const methods:{value:FoodPaymentMethod;name:string}[]=[
 {value:'cash',name:'Dinheiro'},{value:'pix',name:'Pix manual'},
 {value:'card_credit',name:'Cartão de crédito'},{value:'card_debit',name:'Cartão de débito'},
 {value:'meal_voucher',name:'Vale-refeição'}];
type Props={company:FoodCompany;branchId:string;tableId:string;sessionId:string;
 totalCents:number;feeCents:number;sessionState:'open'|'awaiting_bill';
 onBillRequested:()=>void;onSettled:(result:FoodCloseResult)=>void};
export function FoodPartialReceiptsPanel({company,branchId,tableId,sessionId,totalCents,feeCents,
 sessionState,onBillRequested,onSettled}:Props){
 const scope=company.tenantId+':'+company.id+':'+branchId+':'+tableId+':'+sessionId;
 const [receiptRecord,setReceiptRecord]=useState<{scope:string;value:FoodPartialState}|null>(null);
 const snapshot=receiptRecord?.scope===scope?receiptRecord.value:null;
 const [loading,setLoading]=useState(false),[revision,setRevision]=useState(0);
 const [amount,setAmount]=useState(''),[method,setMethod]=useState<FoodPaymentMethod>('cash');
 const [received,setReceived]=useState(false),[busy,setBusy]=useState(false),[problem,setProblem]=useState('');
 const [notice,setNotice]=useState(''),[reverseId,setReverseId]=useState<string|null>(null);
 const [reason,setReason]=useState(''),[returned,setReturned]=useState(false);
 const pending=useRef<{payload:string;key:string}|null>(null);
 const refresh=useCallback(()=>setRevision(n=>n+1),[]);
 useEffect(()=>{
  if(sessionState!=='awaiting_bill')return;
  const controller=new AbortController();
  setLoading(true);
  listFoodPartialReceipts(fetch,company,branchId,tableId,sessionId,controller.signal)
   .then(x=>{if(!controller.signal.aborted){setReceiptRecord({scope,value:x});setProblem('');}})
   .catch((err:unknown)=>{if(!controller.signal.aborted){
     if(err instanceof FoodPartialError&&[401,403,404,428].includes(err.status)){
       setReceiptRecord(null);setAmount('');setReceived(false);setReverseId(null);pending.current=null;
     }
     setProblem(err instanceof FoodPartialError&&err.status===403
      ?'Perfil sem permissão financeira para consultar este atendimento.'
      :'Não foi possível carregar o histórico; confira a conexão antes de cobrar.');
   }}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[company.tenantId,company.id,branchId,tableId,sessionId,sessionState,revision]);
 const cents=decimalBRLToCents(amount);
 const remaining=snapshot?.remainingCents??totalCents;
 const paid=snapshot?.paidCents??0;
 const settled=snapshot?.state==='closed';
 const canReceive=sessionState==='awaiting_bill'&&snapshot!==null&&!problem&&!busy&&!loading&&!settled
   &&cents!=null&&cents<=remaining&&received;
 async function requestBill(){
  if(busy)return;setBusy(true);setProblem('');setNotice('');
  try{await requestSessionBill(fetch,company,branchId,tableId);onBillRequested();
   setNotice('Conta congelada. Agora é possível registrar cada parcela manualmente.');}
  catch{setProblem('Não foi possível solicitar a conta. Confira a conexão e tente novamente.');}
  finally{setBusy(false);}
 }
 async function record(){
  if(!canReceive||cents===null)return;
  const payload=JSON.stringify({sessionId,method,amountCents:cents});
  const intentScope=scope;
  let intent:{key:string;replayed:boolean};
  try{intent=prepareFoodPendingPartial(window.localStorage,intentScope,payload,()=>crypto.randomUUID());}
  catch{setProblem('Há um recebimento incerto anterior ou o armazenamento está indisponível. Recupere o mesmo valor e método antes de iniciar outro.');return;}
  pending.current={payload,key:intent.key};
  setBusy(true);setProblem('');setNotice('');
  try{
   const result=await recordFoodPartialReceipt(fetch,company,branchId,tableId,sessionId,
     method,cents,intent.key);
   clearFoodPendingPartial(window.localStorage,intentScope,intent.key);
   setAmount('');setReceived(false);pending.current=null;refresh();
   if(result.state==='closed')onSettled({state:'closed',amountCents:result.totalCents,
     feeCents,method:result.amountCents===result.totalCents?method:'mixed',replayed:result.replayed});
   else setNotice(result.replayed?'Parcela já registrada antes, sem duplicidade.'
      :'Parcela de '+money(result.amountCents)+' lançada. Restam '+money(result.remainingCents)+'.');
  }catch(e){
   const code=e instanceof FoodPartialError?e.code:'UNAVAILABLE';
   if(e instanceof FoodPartialError&&[400,403,404,409].includes(e.status)){
     clearFoodPendingPartial(window.localStorage,intentScope,intent.key);pending.current=null;
   }
   setProblem(code==='OVERPAYMENT'?'Valor excede o saldo. Atualize a conta.'
     :code==='BILL_REQUIRED'?'Solicite a conta antes de receber parcelas.'
     :code==='RECEIPT_LIMIT'?'Limite de parcelas ou de histórico atingido. Consulte o gestor.'
     :'Registro incerto. Confira o histórico; repetir os mesmos dados usa a mesma chave.');
   refresh();
  }finally{setBusy(false);}
 }
 async function reverse(receiptId:string){
  if(busy||!returned||reason.trim().length<8)return;
  setBusy(true);setProblem('');setNotice('');
  try{
   const result=await reverseFoodPartialReceipt(fetch,company,branchId,tableId,sessionId,receiptId,reason);
   setNotice(result.replayed?'Estorno já estava no histórico.':'Estorno manual auditado. Confira a devolução real.');
   setReverseId(null);setReason('');setReturned(false);refresh();
  }catch(e){
   const code=e instanceof FoodPartialError?e.code:'UNAVAILABLE';
   setProblem(code==='CASH_SHIFT_REQUIRED'?'Para devolver dinheiro registrado num turno, abra um caixa primeiro.'
    :code==='INSUFFICIENT_CASH'?'O caixa atual não possui dinheiro suficiente para esta devolução. Faça um suprimento antes.'
    :code==='REVERSAL_CONFLICT'?'A parcela já foi estornada com outra justificativa.'
    :code==='SESSION_CLOSED'?'A conta já está quitada. Não é possível reabrir o pagamento aqui.'
    :'Estorno incerto. Confira o histórico antes de tentar novamente.');
   refresh();
  }finally{setBusy(false);}
 }
 return <div className="fd-partial-panel" aria-label="Recebimentos parciais">
  <p className="fd-demo-note">Registros manuais, não transações bancárias. A mesa permanece ocupada até quitar a conta. Não emite cobrança nem nota fiscal.</p>
  {sessionState!=='awaiting_bill'
   ?<div className="fd-partial-request"><p>Para receber em etapas, primeiro congele a conta.</p>
      <Button type="button" className="fd-secondary" disabled={busy} onClick={()=>void requestBill()} variant="ghost">
       {busy?'Solicitando…':'Solicitar conta e iniciar parcelas'}</Button></div>
   :<>
    <div className="fd-partial-balances" role="group" aria-label="Resumo das parcelas">
     <div><small>Total da conta</small><strong>{money(snapshot?.totalCents??totalCents)}</strong></div>
     <div><small>Já recebido</small><strong>{money(paid)}</strong></div>
     <div><small>Falta receber</small><strong>{money(remaining)}</strong></div>
    </div>
    <div className="fd-partial-progress" role="progressbar" aria-label="Progresso da conta"
      aria-valuemin={0} aria-valuemax={snapshot?.totalCents??totalCents} aria-valuenow={paid}>
      <span style={{width:String(snapshot?.totalCents?Math.min(100,paid/snapshot.totalCents*100):0)+'%'}}/></div>
    {loading&&<p role="status">Atualizando histórico…</p>}
    <Button className="fd-secondary" type="button" disabled={busy||loading} onClick={refresh} variant="ghost">
     <ArrowCounterClockwise size={16}/> Atualizar recebimentos</Button>
    {!!snapshot?.receipts.length&&<section aria-label="Histórico de parcelas"><h3>Histórico imutável</h3>
     <ul className="fd-partial-history">{snapshot.receipts.map(receipt=><li key={receipt.id}>
      <div><strong>{money(receipt.amountCents)}</strong>
       <span> · {methods.find(x=>x.value===receipt.method)?.name??receipt.method}</span>
       <small>{new Date(receipt.createdAt).toLocaleString('pt-BR')} · {receipt.receivedBy}</small>
       {receipt.reversedAt&&<small>Estornado: {receipt.reversalReason} · {receipt.reversedBy??'gestor'}</small>}
      </div>
      {!receipt.reversedAt&&!settled&&<Button type="button" disabled={busy} className="fd-secondary"
       onClick={()=>{setReverseId(x=>x===receipt.id?null:receipt.id);setReason('');setReturned(false);}} variant="ghost">
       Estornar</Button>}
      {reverseId===receipt.id&&<div className="fd-partial-reverse">
       <p role="alert"><Warning size={16}/> O valor precisa ter sido realmente devolvido. Nenhum banco ou maquininha será acionado.</p>
       <Label>Motivo (mínimo 8 caracteres)<Textarea maxLength={200} value={reason} disabled={busy}
         onChange={e=>setReason(e.target.value)} placeholder="Por que o valor foi devolvido?"/></Label>
       <Label><Checkbox checked={returned} disabled={busy} onCheckedChange={checked=>setReturned(checked===true)}/>
         Confirmo que devolvi {money(receipt.amountCents)} pela forma apropriada</Label>
       <Button type="button" className="fd-secondary" disabled={busy||!returned||reason.trim().length<8}
         onClick={()=>void reverse(receipt.id)} variant="ghost">{busy?'Estornando…':'Confirmar estorno manual'}</Button>
      </div>}
     </li>)}</ul>
    </section>}
    {!settled&&<section className="fd-partial-new">
     <h3>Registrar próxima parcela</h3>
     <div className="fd-partial-fields">
      <Label>Valor recebido (R$)<Input type="text" inputMode="decimal" autoComplete="off"
       value={amount} disabled={busy} placeholder="Ex.: 25,50"
       onChange={e=>{setAmount(e.target.value);setReceived(false);setProblem('');}}/></Label>
      <Label>Forma de recebimento<NativeSelect value={method} disabled={busy}
       onChange={e=>{setMethod(e.target.value as FoodPaymentMethod);setReceived(false);}}>
       {methods.map(x=><option key={x.value} value={x.value}>{x.name}</option>)}
      </NativeSelect></Label>
     </div>
     {cents!==null&&cents>remaining&&<p role="alert" className="fd-inline-error">Valor acima do saldo de {money(remaining)}.</p>}
     <Label className="fd-partial-ack"><Checkbox checked={received} disabled={busy} onCheckedChange={checked=>setReceived(checked===true)}/>
      Confirmo que já recebi este valor fora do Planora</Label>
     <Button type="button" className="fd-pay-btn" disabled={!canReceive} onClick={()=>void record()} variant="ghost">
      <CreditCard size={19}/>{busy?'Registrando…':cents!==null?'Registrar parcela · '+money(cents):'Registrar parcela'}</Button>
    </section>}
   </>}
  {notice&&<p className="fd-real-feedback" role="status"><CheckCircle size={16}/> {notice}</p>}
  {problem&&<p className="fd-inline-error" role="alert"><Warning size={16}/> {problem}</p>}
 </div>;
}
