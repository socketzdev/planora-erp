import {useEffect,useState} from 'react';
import {ShieldCheck,Lightning,ArrowClockwise,ClockCounterClockwise,WarningCircle} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';

type Alert={id:string;itemId:string;itemName:string;quantity:number;minQuantity:number;createdAt:string};
type Workflow={kind:'stock_low';enabled:boolean;updatedAt:string|null;alerts:Alert[]};
type Action={action:string;resourceId:string;resourceName:string;createdAt:string};
const clock=(date:string)=>new Date(date).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
export default function FoodAgentWorkflowPanel({company,branchId}:{company:FoodCompany;branchId:string}){
 const [workflow,setWorkflow]=useState<Workflow|null>(null);
 const [actions,setActions]=useState<Action[]>([]);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const base='/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+'/companies/'+encodeURIComponent(company.id)+
  '/branches/'+encodeURIComponent(branchId)+'/food/ai/agent';
 async function refresh(signal?:AbortSignal){
  if(!branchId)return;
  const [rule,audit]=await Promise.all([fetch(base+'/workflow',{credentials:'include',cache:'no-store',signal}),
    fetch(base+'/activity',{credentials:'include',cache:'no-store',signal})]);
  if(!rule.ok||!audit.ok)throw Error('Apenas gestores com acesso ao estoque e atendimento podem configurar este fluxo.');
  const [next,history]=await Promise.all([rule.json() as Promise<Workflow>,audit.json() as Promise<{actions:Action[]}>]);
  if(signal?.aborted)return;
  if(!next||next.kind!=='stock_low'||typeof next.enabled!=='boolean'||!Array.isArray(next.alerts)
   ||!Array.isArray(history.actions))throw Error('Resposta inválida das automações.');
  setWorkflow(next);setActions(history.actions);setError('');
 }
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setWorkflow(null);setActions([]);setError('');
  void refresh(controller.signal).catch(reason=>{if(!controller.signal.aborted)setError(reason instanceof Error?reason.message:'Não foi possível carregar os fluxos.');})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[company.tenantId,company.id,branchId]);
 async function save(enabled:boolean){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const response=await fetch(base+'/workflow',{method:'POST',credentials:'include',cache:'no-store',
     headers:{'content-type':'application/json'},body:JSON.stringify({enabled})});
   if(!response.ok)throw Error('Não foi possível alterar o fluxo. Confira suas permissões.');
   const next=await response.json() as Workflow;
   if(next.kind!=='stock_low'||next.enabled!==enabled)throw Error('Confirmação inconsistente do servidor.');
   setWorkflow(next);
  }catch(cause){setError(cause instanceof Error?cause.message:'Falha ao configurar fluxo.');}
  finally{setBusy(false);}
 }
 return <section className="pai-side-card pai-workflow-card" aria-label="Agente: automações e auditoria">
  <span className="pai-side-kicker"><Lightning size={16}/> Fluxos e auditoria</span>
  <h2>O agente acompanha.</h2>
  <p>Ative alertas locais quando um insumo atingir ou cruzar o estoque mínimo. Não há mensagens ou pedidos automáticos.</p>
  {loading&&<p role="status">Consultando fluxos…</p>}
  {error&&<p role="alert" className="pai-workflow-error">{error}</p>}
  {workflow&&<div className="pai-workflow-controls">
    <label className="pai-workflow-toggle">
      <input type="checkbox" checked={workflow.enabled} disabled={busy}
       onChange={event=>void save(event.target.checked)}/>
      <span><strong>Alertas de estoque baixo</strong><small>{workflow.enabled?'Ativo nesta unidade':'Desativado nesta unidade'}</small></span>
    </label>
    <small>Gatilhos ocorrem na inclusão de item já abaixo do mínimo ou na passagem de acima para o mínimo/abaixo.</small>
    <button type="button" className="pai-workflow-refresh" disabled={busy} onClick={()=>void refresh().catch(()=>setError('Falha ao atualizar alertas.'))}>
      <ArrowClockwise size={15}/> Atualizar atividade</button>
    <div className="pai-workflow-summary"><strong><WarningCircle size={15}/> Alertas reais</strong>
     {!workflow.alerts.length&&<p>Nenhum alerta registrado nesta unidade.</p>}
     {workflow.alerts.slice(0,5).map(alert=><div key={alert.id} className="pai-workflow-alert">
       <strong>{alert.itemName}</strong><span>{alert.quantity} / mínimo {alert.minQuantity}</span>
       <small>{clock(alert.createdAt)}</small></div>)}
    </div>
  </div>}
  <div className="pai-workflow-summary" aria-label="Auditoria persistente das ações">
   <strong><ShieldCheck size={15}/> Ações confirmadas no servidor</strong>
   {!loading&&!actions.length&&<p>Nenhuma ação do agente concluída nesta unidade.</p>}
   {actions.slice(0,5).map((action,index)=><div key={action.resourceId+'-'+index} className="pai-workflow-alert">
     <strong>{action.action==='food.product.create'?'Produto':action.action==='food.stock.create'?'Estoque':'Mesa'}: {action.resourceName}</strong>
     <small><ClockCounterClockwise size={13}/> {clock(action.createdAt)}</small></div>)}
  </div>
 </section>;
}
