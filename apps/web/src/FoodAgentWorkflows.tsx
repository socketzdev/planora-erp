import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {useEffect,useState} from 'react';
import {Clock,ShieldCheck,ArrowsClockwise,CheckCircle,WarningCircle} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import {getAgentWorkflows,saveAgentWorkflow,AgentWorkflowError,type AgentWorkflowState,type WorkflowKind} from './food-agent-workflows.mjs';

type Props={company:FoodCompany;branchId:string};
const definitions=[
 {kind:'low_stock' as const,name:'Estoque abaixo do mínimo',
  description:'Conta insumos no limite ou abaixo dele. Não modifica quantidades.'},
 {kind:'table_attention' as const,name:'Mesas que exigem atenção',
  description:'Conta mesas aguardando conta, bloqueadas ou em limpeza. Não altera o atendimento.'}
];
const intervals=[{value:15,label:'A cada 15 minutos'},{value:60,label:'A cada hora'},
 {value:240,label:'A cada 4 horas'},{value:1440,label:'A cada 24 horas'}];
const label=(kind:WorkflowKind)=>kind==='low_stock'?'Estoque':'Mesas';

export default function FoodAgentWorkflows({company,branchId}:Props){
 const [state,setState]=useState<AgentWorkflowState|null>(null);
 const [selected,setSelected]=useState<Record<WorkflowKind,number>>({low_stock:60,table_attention:60});
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState<WorkflowKind|null>(null);
 const [error,setError]=useState('');
 const [success,setSuccess]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  setError('');setSuccess('');setState(null);
  if(!branchId)return()=>controller.abort();
  setLoading(true);
  void getAgentWorkflows(fetch,company,branchId,controller.signal)
    .then(result=>{if(controller.signal.aborted)return;
      setState(result);setSelected({
        low_stock:result.workflows.find(w=>w.kind==='low_stock')?.intervalMinutes??60,
        table_attention:result.workflows.find(w=>w.kind==='table_attention')?.intervalMinutes??60
      });
    })
    .catch(reason=>{if(controller.signal.aborted)return;setError(reason instanceof AgentWorkflowError&&reason.status===403
      ?'Somente gestores autorizados podem configurar estes monitores.'
      :'Não foi possível carregar os workflows desta unidade.');})
    .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[company.tenantId,company.id,branchId]);
 async function refresh(){
  if(!branchId)return;
  setLoading(true);setError('');
  try{setState(await getAgentWorkflows(fetch,company,branchId));}
  catch{setError('Não foi possível atualizar os workflows.');}
  finally{setLoading(false);}
 }
 async function save(kind:WorkflowKind,enabled:boolean){
  if(!branchId||saving||loading)return;
  setSaving(kind);setError('');setSuccess('');
  try{
   await saveAgentWorkflow(fetch,company,branchId,{kind,enabled,intervalMinutes:selected[kind]});
   setState(await getAgentWorkflows(fetch,company,branchId));
   setSuccess(enabled?'Monitor ativado. Próxima verificação agendada.':'Monitor pausado. Nenhuma nova execução será agendada.');
  }catch(reason){setError(reason instanceof AgentWorkflowError&&reason.status===403
   ?'Sua permissão para esta unidade não permite modificar os workflows.'
   :'Não foi possível confirmar a configuração. Atualize a lista para verificar o estado.');}
  finally{setSaving(null);}
 }
 return <section className="pai-wf-panel" aria-label="Workflows recorrentes do Planora Agent">
  <div className="pai-wf-heading">
   <div><span className="pai-wf-kicker"><Clock size={14}/> WORKFLOWS</span><h3>Seus monitores</h3></div>
   <Button type="button" onClick={()=>void refresh()} disabled={loading||saving!==null} aria-label="Atualizar workflows" variant="ghost"><ArrowsClockwise size={16}/></Button>
  </div>
  <p className="pai-wf-description">Verificações opcionais e automáticas. O sistema só registra contagens: nunca altera pedidos, estoque ou dinheiro.</p>
  {!branchId&&<p className="pai-hub-muted">Selecione uma unidade para começar.</p>}
  {loading&&<p className="pai-hub-muted" role="status">Carregando verificações…</p>}
  {error&&<p className="pai-wf-error" role="alert"><WarningCircle size={15}/>{error}</p>}
  {success&&<p className="pai-wf-success" role="status"><CheckCircle size={15}/>{success}</p>}
  {branchId&&state&&<div className="pai-wf-cards">{definitions.map(def=>{
   const item=state.workflows.find(work=>work.kind===def.kind);
   return <article className={'pai-wf-card '+(item?.enabled?'is-enabled':'')} key={def.kind}>
    <div className="pai-wf-card-title"><strong>{def.name}</strong>
     <span>{item?.enabled?'Ativo':'Desligado'}</span></div>
    <p>{def.description}</p>
    <Label>Frequência
     <NativeSelect value={selected[def.kind]} disabled={saving!==null}
       onChange={e=>setSelected(v=>({...v,[def.kind]:Number(e.target.value)}))}>
      {intervals.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}
     </NativeSelect>
    </Label>
    {item?.nextRunAt&&<small>Próxima: {new Date(item.nextRunAt).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</small>}
    <div className="pai-wf-buttons">
     <Button type="button" disabled={saving!==null||loading} className="is-primary"
       onClick={()=>void save(def.kind,true)} variant="ghost">{saving===def.kind?'Salvando…':item?.enabled?'Salvar frequência':'Ativar'}</Button>
     {item?.enabled&&<Button type="button" disabled={saving!==null||loading}
       onClick={()=>void save(def.kind,false)} variant="ghost">Pausar</Button>}
    </div>
   </article>;
  })}</div>}
  {state&&<section className="pai-wf-history" aria-label="Últimas verificações do worker">
   <h4>Últimas verificações</h4>
   {!state.runs.length?<p className="pai-hub-muted">Nenhuma execução até agora. O worker deve estar ativo.</p>:<ol>
    {state.runs.slice(0,10).map(item=><li key={item.id}>
     <span><strong>{label(item.kind)}</strong> · {item.count===0?'Nenhum sinal':item.count+' item(ns) para conferir'}</span>
     <time dateTime={item.evaluatedAt}>{new Date(item.evaluatedAt).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time>
    </li>)}
   </ol>}
  </section>}
  <p className="pai-wf-disclaimer"><ShieldCheck size={14}/> Só gestores podem ativar. Para executar verificações agendadas, o worker do Planora deve estar rodando. Nenhum dado é enviado ao Gemini por esses monitores.</p>
 </section>;
}
