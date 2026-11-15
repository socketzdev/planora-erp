import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {useEffect,useRef,useState} from 'react';
import {getPlatformOperations,PlatformOperationsError,type PlatformJob} from './platform-operations.mjs';
import {getActivationReadiness,ActivationReadinessError} from './platform-activation-readiness.mjs';
import {actionTypes,buildPlatformHandoff,type PlatformHandoff,type PlatformHandoffAction} from './platform-ai-handoff.mjs';

export default function PlatformAIHandoff({onAccessChange}:{onAccessChange:()=>void}){
  const [jobs,setJobs]=useState<PlatformJob[]|null>(null);
  const [target,setTarget]=useState('');
  const [action,setAction]=useState<PlatformHandoffAction>('platform.company.activate');
  const [plan,setPlan]=useState<PlatformHandoff|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  function resetSelection(){setPlan(null);setError('');}
  async function load(){
    if(busy)return;
    controller.current?.abort();
    const current=new AbortController();controller.current=current;
    setBusy(true);setError('');setPlan(null);
    try{
      const data=await getPlatformOperations(fetch,current.signal,50);
      if(current.signal.aborted)return;
      setJobs(data.jobs);
      setTarget(data.jobs.length?`${data.jobs[0].tenantId}:${data.jobs[0].companyId}`:'');
    }catch(e){
      if(current.signal.aborted)return;
      if(e instanceof PlatformOperationsError&&[401,403,428].includes(e.status)){onAccessChange();return;}
      setError('O registro de operações está indisponível ou o acesso mudou. Atualize novamente.');
    }finally{if(controller.current===current){controller.current=null;setBusy(false);}}
  }
  async function preview(){
    if(busy||!jobs||!target)return;
    const selected=jobs.find(job=>`${job.tenantId}:${job.companyId}`===target);
    if(!selected)return;
    controller.current?.abort();
    const current=new AbortController();controller.current=current;
    setBusy(true);setError('');setPlan(null);
    try{
      const readiness=action==='platform.company.activate'
        ?await getActivationReadiness(fetch,selected.tenantId,selected.companyId,current.signal)
        :undefined;
      if(current.signal.aborted)return;
      const next=buildPlatformHandoff(action,selected,readiness);
      setPlan(next);
    }catch(e){
      if(current.signal.aborted)return;
      if(e instanceof ActivationReadinessError&&[401,403,428].includes(e.status)){onAccessChange();return;}
      setError('Não foi possível conferir os requisitos dessa empresa. Nenhuma operação foi executada.');
    }finally{if(controller.current===current){controller.current=null;setBusy(false);}}
  }
  return <section className="pai-side-card pai-action-planner" aria-label="Planos de ação com aprovação humana">
    <span className="pai-side-kicker">Plano de ação seguro</span>
    <h2>Planejar antes de executar.</h2>
    <p>Escolha explicitamente uma empresa. A prévia consulta fontes autenticadas; a IA não escolhe IDs, não recebe credenciais nem executa alterações.</p>
    {!jobs&&<Button className="pai-action-primary" type="button" onClick={()=>void load()} disabled={busy} variant="ghost">
      {busy?'Consultando…':'Carregar empresas da operação'}
    </Button>}
    {jobs&&<div className="pai-action-form">
      <Label htmlFor="pai-action-target">Empresa</Label>
      <NativeSelect id="pai-action-target" value={target} disabled={busy} onChange={e=>{setTarget(e.target.value);resetSelection();}}>
        {jobs.map(job=><option key={`${job.tenantId}:${job.companyId}`} value={`${job.tenantId}:${job.companyId}`}>
          {job.companyName} · {job.state}
        </option>)}
      </NativeSelect>
      <Label htmlFor="pai-action-kind">Ação planejada</Label>
      <NativeSelect id="pai-action-kind" value={action} disabled={busy}
        onChange={e=>{setAction(e.target.value as PlatformHandoffAction);resetSelection();}}>
        {Object.entries(actionTypes).map(([id,config])=><option key={id} value={id}>{config.label}</option>)}
      </NativeSelect>
      <Button className="pai-action-primary" type="button" disabled={busy||!target}
        onClick={()=>void preview()} variant="ghost">{busy?'Conferindo requisitos…':'Gerar prévia auditável'}</Button>
      <Button className="pai-action-secondary" type="button" disabled={busy} onClick={()=>void load()} variant="ghost">Atualizar dados do servidor</Button>
    </div>}
    {jobs?.length===0&&<p role="status">Nenhuma empresa encontrada na amostra de operações.</p>}
    {error&&<p className="pai-action-error" role="alert">{error}</p>}
    {plan&&<div className="pai-action-preview">
      <strong>{plan.title}: {plan.companyName}</strong>
      <span className="pai-action-status">{plan.status==='reviewable'
        ?'Pronto para revisão humana':'Bloqueado por requisitos'}</span>
      <ol>{plan.steps.map(step=><li key={step}>{step}</li>)}</ol>
      {plan.blockers.length>0&&<div className="pai-action-blockers">
        <strong>Bloqueios atuais</strong>
        <ul>{plan.blockers.map((message,i)=><li key={i}>{message}</li>)}</ul>
      </div>}
      <p>Esta prévia é somente leitura. O operador deverá conferir novamente o contexto no fluxo oficial antes de qualquer aprovação.</p>
      <a className="pai-action-primary" href={plan.destination}>Abrir aprovação no Superadmin</a>
    </div>}
    <small className="pai-action-note">Sem execução automática, SQL livre, pagamentos ou acesso concedido pelo Gemini.</small>
  </section>;
}
