import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import PlatformCompanyCreate, {companyDraftKey, type CompanyDraftStore} from './PlatformCompanyCreate';
import { companyDate, tenantStatus, type CompanyDetails } from './platform-company-data';
import { finishProvisionRetry, prepareProvisionRetry } from './provision-retry.mjs';
import {approveActivation,blockerLabels,getActivationReadiness,ActivationReadinessError,type ActivationReadiness} from './platform-activation-readiness.mjs';
import {companyProgressInterval,mayRefreshCompanyProgress} from './platform-auto-refresh.mjs';

type Catalog = {id:string;name:string;segments:{name:string}[]};
export default function PlatformCompanyDetails({viewerId, draftStore, tenantId, companyId, canEdit, canActivate, canOwner, catalog, catalogAllowed, catalogError, reloadCatalog, onAccessChange}: {
  viewerId:string; draftStore:CompanyDraftStore; tenantId:string; companyId:string; canEdit:boolean; canActivate:boolean; canOwner:boolean; catalog:Catalog[] | null; catalogAllowed:boolean; catalogError:boolean; reloadCatalog:()=>void; onAccessChange:()=>void;
}) {
  const [company,setCompany] = useState<CompanyDetails | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const loadedIdentity=useRef('');
  const detailsInFlight=useRef(false);
  const [syncing,setSyncing]=useState(false);
  const [syncError,setSyncError]=useState('');
  const [syncedAt,setSyncedAt]=useState<number|null>(null);
  const [readiness,setReadiness] = useState<ActivationReadiness|null>(null);
  const [readinessLoading,setReadinessLoading] = useState(true);
  const [readinessError,setReadinessError] = useState('');
  const [showActivationConfirm,setShowActivationConfirm] = useState(false);
  const [activationPhrase,setActivationPhrase] = useState('');
  const [activationBusy,setActivationBusy] = useState(false);
  const [activationError,setActivationError] = useState('');
  const [activationNotice,setActivationNotice] = useState('');
  const [mfaStepUp,setMfaStepUp] = useState(false);
  const [mfaCode,setMfaCode] = useState('');
  const [mfaBusy,setMfaBusy] = useState(false);
  const [mfaError,setMfaError] = useState('');
  const activationAttempt=useRef<{token:string;key:string}|null>(null);
  const [editing,setEditing] = useState(false);
  const [ownerEmail,setOwnerEmail] = useState('');
  const [ownerBusy,setOwnerBusy] = useState(false);
  const [ownerError,setOwnerError] = useState('');
  const [ownerMessage,setOwnerMessage] = useState('');
  const [confirmRevoke,setConfirmRevoke] = useState(false);
  const [retrying,setRetrying] = useState(false);
  const [retryError,setRetryError] = useState('');
  const [retryMessage,setRetryMessage] = useState('');
  const [duplicateRetry,setDuplicateRetry] = useState(false);
  const retryInFlight=useRef<AbortController | null>(null);
  useEffect(()=>{setRetrying(false);setRetryError('');setRetryMessage('');setDuplicateRetry(false);return ()=>{retryInFlight.current?.abort();retryInFlight.current=null;};},[viewerId,tenantId,companyId]);
  const accessChange=useRef(onAccessChange); accessChange.current=onAccessChange;
  useEffect(()=>{
    setShowActivationConfirm(false);setActivationPhrase('');setActivationBusy(false);
    setActivationError('');setActivationNotice('');setMfaStepUp(false);setMfaCode('');setMfaError('');
    activationAttempt.current=null;
  },[tenantId,companyId,viewerId]);
  useEffect(() => {
    const identity=`${viewerId}:${tenantId}:${companyId}`;
    const firstLoad=loadedIdentity.current!==identity;
    loadedIdentity.current=identity;
    const controller=new AbortController();
    detailsInFlight.current=true;
    if (firstLoad) { setLoading(true);setCompany(null);setSyncedAt(null); }
    else setSyncing(true);
    setError('');setSyncError('');
    void (async () => {
      try {
        const response=await fetch(`/api/platform/companies/${encodeURIComponent(tenantId)}/${encodeURIComponent(companyId)}`,{
          credentials:'include',cache:'no-store',signal:controller.signal
        });
        if (controller.signal.aborted) return;
        if ([401,403,428].includes(response.status)) {
          setCompany(null);setError('Seu acesso mudou. Verificando novamente…');accessChange.current();return;
        }
        if (response.status===404) {setCompany(null);setError('Empresa não encontrada.');return;}
        if (!response.ok) throw new Error('indisponível');
        const data:{company:CompanyDetails}=await response.json();
        if (controller.signal.aborted) return;
        if (!data.company || typeof data.company.id!=='string' || typeof data.company.tenantId!=='string' || data.company.id.toLowerCase()!==companyId.toLowerCase() || data.company.tenantId.toLowerCase()!==tenantId.toLowerCase())
          throw new Error('Identidade da empresa incompatível');
        setCompany(data.company);
        setSyncedAt(Date.now());
      } catch (cause) {
        if (controller.signal.aborted || (cause instanceof DOMException && cause.name==='AbortError')) return;
        if (firstLoad) setError('Não foi possível carregar os detalhes da empresa.');
        else setSyncError('Não foi possível sincronizar a empresa. Os dados apresentados são da última consulta confirmada.');
      } finally {
        if (!controller.signal.aborted) {setLoading(false);setSyncing(false);detailsInFlight.current=false;}
      }
    })();
    return () => {controller.abort();detailsInFlight.current=false;};
  },[tenantId,companyId,viewerId,revision]);

  // Provisionamento é executado pelo worker; esta tela apenas consulta o resultado.
  // Nunca dispara retry, ativação ou criação sem a decisão explícita do operador.
  useEffect(()=>{
    const interval=companyProgressInterval(company);
    if(!interval || editing || activationBusy || retrying || ownerBusy
      || showActivationConfirm || mfaStepUp)return;
    let lastRefresh=Date.now();
    const refresh=()=>{
      const now=Date.now();
      if(now-lastRefresh<8000 || detailsInFlight.current)return;
      if(!mayRefreshCompanyProgress({
        visible:document.visibilityState==='visible',
        online:navigator.onLine,
        editing,approving:activationBusy || ownerBusy || mfaStepUp,
        retrying,confirming:showActivationConfirm
      }))return;
      lastRefresh=now;
      setRevision(value=>value+1);
    };
    const timer=window.setInterval(refresh,interval);
    window.addEventListener('focus',refresh);
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',refresh);
    return()=>{
      window.clearInterval(timer);
      window.removeEventListener('focus',refresh);
      window.removeEventListener('online',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[viewerId,tenantId,companyId,company?.tenantStatus,company?.provisioning?.state,
    editing,activationBusy,retrying,ownerBusy,showActivationConfirm,mfaStepUp]);
  useEffect(()=>{
    const controller=new AbortController();
    setReadiness(null);setReadinessLoading(true);setReadinessError('');
    void getActivationReadiness(fetch,tenantId,companyId,controller.signal)
      .then(value=>{if(!controller.signal.aborted)setReadiness(value);})
      .catch(cause=>{
        if(controller.signal.aborted)return;
        if(cause instanceof ActivationReadinessError&&[401,403,428].includes(cause.status)){
          accessChange.current();return;
        }
        setReadinessError('Não foi possível verificar os pré-requisitos. Nenhuma ativação foi realizada.');
      })
      .finally(()=>{if(!controller.signal.aborted)setReadinessLoading(false);});
    return()=>controller.abort();
  },[tenantId,companyId,viewerId,revision]);
  async function refreshActivationMfa(){
    if(!/^\d{6}$/.test(mfaCode)||mfaBusy)return;
    setMfaBusy(true);setMfaError('');
    try{
      const response=await fetch('/api/platform/verify-mfa',{
        method:'POST',credentials:'include',headers:{'content-type':'application/json'},
        body:JSON.stringify({code:mfaCode}),cache:'no-store'
      });
      setMfaCode('');
      if(response.status===200){
        setMfaStepUp(false);
        setActivationError('Segundo fator atualizado. Confira e clique novamente em Aprovar ativação.');
        return;
      }
      if([401,403].includes(response.status)){onAccessChange();return;}
      if(response.status===429){setMfaError('Muitas tentativas. Aguarde o bloqueio temporário.');return;}
      setMfaError('Código inválido ou autenticação indisponível. Verifique seu autenticador.');
    }catch{setMfaCode('');setMfaError('O autenticador não pôde ser validado no servidor.');}
    finally{setMfaBusy(false);}
  }
  async function activateCompany(){
    if(!canActivate||!readiness?.readyForManualApproval||activationPhrase!=='ATIVAR EMPRESA'||activationBusy)return;
    setActivationBusy(true);setActivationError('');setActivationNotice('');
    const token=readiness.approvalToken;
    if(activationAttempt.current?.token!==token)
      activationAttempt.current={token,key:crypto.randomUUID()};
    try{
      const result=await approveActivation(fetch,tenantId,companyId,viewerId,token,
        activationAttempt.current.key,'ATIVAR EMPRESA');
      setShowActivationConfirm(false);setActivationPhrase('');
      setActivationNotice(result.replayed
        ? 'Ativação anterior confirmada novamente. Empresa ativa.'
        : 'Empresa ativada com aprovação registrada e auditoria. Confira os módulos e os acessos.');
      activationAttempt.current=null;
      setRevision(value=>value+1);
    }catch(cause){
      if(cause instanceof ActivationReadinessError&&cause.status===428&&cause.code==='MFA_RECENT_REQUIRED'){
        setMfaStepUp(true);
        setActivationError('A operação exige código TOTP validado nos últimos dois minutos.');
        return;
      }
      if(cause instanceof ActivationReadinessError&&[401,403,428].includes(cause.status)){
        onAccessChange();return;
      }
      if(cause instanceof ActivationReadinessError&&cause.code==='ACTIVATION_DISABLED'){
        setActivationError('A ativação ainda está desabilitada neste ambiente. Um operador deve homologar e liberar o recurso no servidor.');
      }else if(cause instanceof ActivationReadinessError&&['STATE_CONFLICT','PREFLIGHT_REQUIRED'].includes(cause.code)){
        setActivationError('Os pré-requisitos mudaram ou a confirmação expirou. Atualize a verificação antes de tentar novamente.');
        activationAttempt.current=null;setShowActivationConfirm(false);setActivationPhrase('');
        setRevision(value=>value+1);
      }else{
        setActivationError('Não foi possível confirmar o resultado. Revise a situação da empresa antes de tentar novamente com esta mesma solicitação.');
      }
    }finally{setActivationBusy(false);}
  }
  async function retryProvision(startNew=false) {
    if (retryInFlight.current) return;
    const controller=new AbortController(); retryInFlight.current=controller;
    setRetrying(true); setRetryError(''); setRetryMessage(''); setDuplicateRetry(false);
    try {
      const storageKey=`planora.company.provision.${tenantId}.${companyId}:actor:${encodeURIComponent(viewerId)}`;
      const attempt=await prepareProvisionRetry(sessionStorage,localStorage,storageKey,viewerId,navigator.locks,startNew);
      if (controller.signal.aborted) return;
      if (attempt.kind==='completed') {setDuplicateRetry(true);setRetryMessage('Uma solicitação anterior já foi confirmada. Confira o andamento antes de iniciar outra.');return;}
      if (attempt.kind==='pending') {setRetryError('Há uma solicitação anterior sem confirmação. Use “Tentar novamente” para recuperar o resultado antes de iniciar outra.');return;}
      if (attempt.kind!=='ready') throw new Error('referência indisponível');
      const requestKey=attempt.key;
      const response=await fetch(`/api/platform/companies/${encodeURIComponent(tenantId)}/${encodeURIComponent(companyId)}/provision-retry`,{
        method:'POST',credentials:'include',headers:{'content-type':'application/json','x-planora-actor':viewerId,'idempotency-key':requestKey},body:'{}',signal:controller.signal,
      });
      if (controller.signal.aborted) return;
      if ([401,403,428].includes(response.status)) { setRetryError('Seu acesso mudou. Verificando novamente…'); onAccessChange(); return; }
      if (response.status===409) {await finishProvisionRetry(sessionStorage,localStorage,storageKey,viewerId,navigator.locks,requestKey,'conflict');if (!controller.signal.aborted) setRetryError('A situação mudou. Atualize o andamento; sua solicitação permanece registrada neste navegador.');return;}
      if (!response.ok || (await response.json() as {result?:string}).result!=='accepted') throw new Error('indisponível');
      if (controller.signal.aborted) return;
      if (!await finishProvisionRetry(sessionStorage,localStorage,storageKey,viewerId,navigator.locks,requestKey,'accepted')) throw new Error('armazenamento indisponível');
      if (controller.signal.aborted) return;
      setRetryMessage('Solicitação confirmada, inclusive se já havia sido enviada antes. Confira o andamento; se continuar com falha, revise os dados e solicite outra tentativa.');
      setRevision(value=>value+1);
    } catch { if (!controller.signal.aborted) setRetryError('Não foi possível solicitar uma nova tentativa. Confira o andamento e tente novamente.'); }
    finally {if (!controller.signal.aborted) setRetrying(false);if (retryInFlight.current===controller) retryInFlight.current=null;}
  }
  async function ownerCall(path: string, body: object): Promise<Response> {
    return fetch(path, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'x-planora-actor': viewerId, 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) });
  }
  async function indicateOwner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ownerBusy || !canOwner) return;
    const email = ownerEmail.trim().toLowerCase();
    if (!email) { setOwnerError('Informe o e-mail da pessoa responsável.'); return; }
    setOwnerBusy(true); setOwnerError(''); setOwnerMessage('');
    try {
      const response = await ownerCall(`/api/platform/companies/${encodeURIComponent(tenantId)}/${encodeURIComponent(companyId)}/owner-link`, { email });
      if ([401,403,428].includes(response.status)) { onAccessChange(); return; }
      if (response.status === 404) { setOwnerError('Não existe conta com este e-mail. Crie a conta da pessoa responsável antes de indicá-la.'); return; }
      if (response.status === 409) { setOwnerError('Já existe um vínculo ativo para esta empresa.'); return; }
      if (!response.ok) throw new Error('falha');
      setOwnerEmail(''); setOwnerMessage('Indicação registrada. A pessoa responsável precisa confirmar o vínculo no próprio acesso.');
      setRevision(value => value + 1);
    } catch { setOwnerError('Não foi possível registrar a indicação. Tente novamente.'); }
    finally { setOwnerBusy(false); }
  }
  async function revokeOwner() {
    if (ownerBusy || !canOwner) return;
    setOwnerBusy(true); setOwnerError(''); setOwnerMessage('');
    try {
      const response = await ownerCall(`/api/platform/companies/${encodeURIComponent(tenantId)}/${encodeURIComponent(companyId)}/owner-link/revoke`, {});
      if ([401,403,428].includes(response.status)) { onAccessChange(); return; }
      if (response.status === 404) { setOwnerError('Não há vínculo ativo para revogar.'); setConfirmRevoke(false); return; }
      if (!response.ok) throw new Error('falha');
      setOwnerMessage('Vínculo revogado. O acesso da pessoa responsável foi encerrado.');
      setConfirmRevoke(false);
      setRevision(value => value + 1);
    } catch { setOwnerError('Não foi possível revogar o vínculo. Tente novamente.'); }
    finally { setOwnerBusy(false); }
  }
  if (loading || loadedIdentity.current!==`${viewerId}:${tenantId}:${companyId}`
    || (company && (company.tenantId.toLowerCase()!==tenantId.toLowerCase() || company.id.toLowerCase()!==companyId.toLowerCase())))
    return <div className="platform-empty-state" role="status">Carregando empresa…</div>;
  if (error || !company) return <div className="platform-empty-state" role="alert">{error || 'Empresa não encontrada.'} <Button type="button" onClick={()=>setRevision(value=>value+1)} variant="ghost">Tentar novamente</Button> <a href="/app/empresas">Voltar ao diretório</a></div>;
  if ((editing || draftStore.has(companyDraftKey(company))) && canEdit) return <PlatformCompanyCreate viewerId={viewerId} draftStore={draftStore} editing={company} directoryAllowed catalog={catalog} catalogAllowed={catalogAllowed} catalogError={catalogError} reloadCatalog={reloadCatalog} onAccessChange={onAccessChange}/>;
  const product=catalog?.find(item=>item.id===company.ecosystemId)?.name;
  const value=(label:string,content:string | null | undefined) => <div><dt>{label}</dt><dd>{content || 'Não informado'}</dd></div>;
  const provisioning=company.provisioning;
  const provisioningStatus:Record<string,string>={queued:'Na fila',running:'Em andamento',retry_wait:'Aguardando nova tentativa',blocked:'Aguardando informações',failed:'Falha na preparação',completed:'Concluído'};
  const stepLabels:Record<string,string>={validate:'Conferir estrutura inicial',owner:'Definir responsável',plan:'Vincular plano',activate:'Ativar ambiente'};
  const stepStatus:Record<string,string>={waiting:'Aguardando',completed:'Concluída',failed:'Falhou'};
  return <>
    <a className="platform-back" href="/app/empresas">← Voltar para empresas</a>
    <div className="platform-intro"><div><p className="platform-eyebrow">CADASTRO DA EMPRESA</p><h1>{company.name}</h1><p>Dados e situação do espaço cadastrado.</p></div>{canEdit && <Button type="button" className="company-primary-button" onClick={()=>setEditing(true)} variant="ghost">Editar dados</Button>}</div>
    <section className="company-details-panel" aria-labelledby="company-details-title"><div className="company-details-heading"><div><h2 id="company-details-title">Informações da empresa</h2><p>Cadastrada em {companyDate(company.createdAt)}</p></div><span className={`company-status ${company.tenantStatus==='active' ? 'is-active' : ''}`}>{tenantStatus(company.tenantStatus)}</span></div>
      {!company.profileAvailable && <div className="company-form-notice">Este cadastro antigo ainda não possui dados complementares. {canEdit && 'Use a edição para adicioná-los.'}</div>}
      <dl className="company-review company-details-list">{value('Nome fantasia',company.name)}{value('Razão social',company.legalName)}{value('CPF ou CNPJ',company.document)}{value('E-mail corporativo',company.email)}{value('Telefone',company.phone)}{value('WhatsApp',company.whatsapp)}{value('Site',company.website)}{value('Inscrição estadual',company.stateRegistration)}{value('Inscrição municipal',company.municipalRegistration)}{value('Endereço',company.address)}{value('Cidade',company.city)}{value('Estado',company.state)}{value('CEP',company.postalCode)}{value('País',company.country)}{value('Fuso horário',company.timezone)}{value('Moeda',company.currency)}{value('Idioma',company.locale)}{value('Produto',product ?? (company.ecosystemId ? 'Produto associado' : null))}{value('Segmento',company.segmentName)}</dl>
    </section>
    <section className="company-details-panel company-provision-panel" aria-labelledby="provision-title">
      <div className="company-details-heading"><div><h2 id="provision-title">Preparação do ambiente</h2><p>O acompanhamento é automático enquanto o cadastro estiver pendente. A aprovação final continua manual.</p></div>{provisioning && <span className="company-status">{provisioningStatus[provisioning.state] ?? 'Situação desconhecida'}</span>}</div>
      <p className="platform-caption" role="status" aria-live="polite">
        {syncing ? 'Sincronizando andamento…' : syncedAt ? `Última consulta: ${new Date(syncedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}` : 'Aguardando primeira consulta…'}
        {companyProgressInterval(company) ? ' · Atualização automática ativa com a página visível.' : ' · Acompanhamento automático concluído.'}
      </p>
      {syncError && <p className="company-form-error" role="alert">{syncError} <Button type="button" className="company-secondary-button" disabled={syncing} onClick={()=>setRevision(value=>value+1)} variant="ghost">Tentar novamente</Button></p>}
      {provisioning ? <><ol className="company-provision-steps">{provisioning.steps.map((step,index)=><li key={step.step}><span className={step.state==='completed' ? 'is-complete' : ''} aria-hidden="true">{step.state==='completed' ? '✓' : index+1}</span><strong>{stepLabels[step.step] ?? step.step}</strong><small>{stepStatus[step.state] ?? 'Situação desconhecida'}</small></li>)}</ol>
        {provisioning.blockedReason==='OWNER_AND_PLAN_REQUIRED' && <div className="company-form-notice">A estrutura inicial foi conferida. O ambiente ainda aguarda a definição do responsável e do plano comercial.</div>}
        {provisioning.blockedReason==='PLAN_REQUIRED' && <div className="company-form-notice">A estrutura inicial foi conferida e o responsável está vinculado. O ambiente ainda aguarda o plano comercial, que será disponibilizado na etapa de planos.</div>}
        <div className="company-provision-actions"><Button className="company-secondary-button" type="button" disabled={syncing} onClick={()=>setRevision(value=>value+1)} variant="ghost">{syncing?'Atualizando…':'Atualizar andamento'}</Button>{provisioning.state==='failed' && company.tenantStatus==='pending' && canEdit && <Button className="company-primary-button" type="button" disabled={retrying} onClick={()=>void retryProvision()} variant="ghost">{retrying ? 'Solicitando…' : 'Tentar novamente'}</Button>}</div>{provisioning.state==='failed' && company.tenantStatus!=='pending' && <p className="platform-caption">Uma nova tentativa só está disponível enquanto o cadastro estiver pendente.</p>}{retryMessage && <p className="company-form-notice" role="status">{retryMessage}</p>}{duplicateRetry && provisioning.state==='failed' && company.tenantStatus==='pending' && canEdit && <Button className="company-secondary-button" type="button" disabled={retrying} onClick={()=>void retryProvision(true)} variant="ghost">Solicitar outra tentativa</Button>}{retryError && <p className="company-form-error" role="alert">{retryError}</p>}</> : <div className="company-form-notice">Ainda não há uma preparação registrada para esta empresa.</div>}
    </section>
    <section className="company-details-panel company-activation-panel" aria-labelledby="activation-check-title">
      <div className="company-details-heading"><div><h2 id="activation-check-title">Pré-requisitos de ativação</h2>
        <p>Verificação auditada no servidor com autenticação MFA. Somente leitura.</p></div>
        {readiness&&<span className={`company-status ${readiness.readyForManualApproval?'is-active':''}`}>
          {readiness.readyForManualApproval?'Requisitos conferidos':'Aguardando requisitos'}
        </span>}</div>
      {readinessLoading&&<p className="platform-caption" role="status">Conferindo cadastro, responsável, contrato e provisionamento…</p>}
      {readinessError&&<p className="company-form-error" role="alert">{readinessError}
        <Button className="company-secondary-button" type="button" onClick={()=>setRevision(value=>value+1)} variant="ghost">Reverificar</Button></p>}
      {readiness&&!readiness.readyForManualApproval&&<>
        <p className="platform-caption">Antes da aprovação humana, estes pontos precisam ser resolvidos:</p>
        <ul className="company-activation-blockers">{readiness.blockers.map(blocker=>
          <li key={blocker}>{blockerLabels[blocker]}</li>
        )}</ul>
      </>}
      {readiness?.readyForManualApproval&&<div className="company-form-notice" role="status">
        Os requisitos conhecidos foram conferidos. A ativação exige autorização explícita de administrador com MFA,
        nova verificação transacional e auditoria. Nenhum pagamento automático é confirmado.
      </div>}
      {canActivate&&readiness?.readyForManualApproval&&company.tenantStatus==='pending'&&
        (showActivationConfirm?<div className="company-activation-confirm" role="group" aria-label="Confirmar ativação de empresa">
          <p><strong>Confirme a ativação de {company.name}.</strong> A mudança libera o espaço pendente para uso.
            Confira o contrato manual, responsável e acesso dos funcionários antes de continuar.</p>
          <Label htmlFor="company-activation-phrase">Digite ATIVAR EMPRESA para autorizar a mudança</Label>
          <Input id="company-activation-phrase" autoComplete="off" value={activationPhrase}
            onChange={event=>setActivationPhrase(event.target.value)} maxLength={20} disabled={activationBusy}/>
          <div className="company-provision-actions">
            <Button type="button" className="company-secondary-button" disabled={activationBusy} onClick={()=>{
              setShowActivationConfirm(false);setActivationPhrase('');setActivationError('');
            }} variant="ghost">Cancelar</Button>
            <Button type="button" className="company-primary-button" disabled={activationBusy||activationPhrase!=='ATIVAR EMPRESA'}
              onClick={()=>void activateCompany()} variant="ghost">{activationBusy?'Confirmando…':'Aprovar ativação'}</Button>
          </div>
        </div>:<Button type="button" className="company-primary-button" onClick={()=>{
          setShowActivationConfirm(true);setActivationError('');setActivationPhrase('');
        }} variant="ghost">Revisar e aprovar ativação</Button>)}
      {mfaStepUp&&readiness?.readyForManualApproval&&showActivationConfirm&&
        <div className="company-activation-confirm" role="group" aria-label="Confirmar MFA recente">
          <p><strong>Segurança adicional.</strong> Valide novamente o código temporário do autenticador
             antes de autorizar a ativação. O código não é enviado ao Gemini.</p>
          <Label htmlFor="company-activation-mfa-code">Código TOTP de seis dígitos</Label>
          <Input id="company-activation-mfa-code" inputMode="numeric" pattern="[0-9]{6}"
            type="text" maxLength={6} autoComplete="one-time-code" value={mfaCode}
            onChange={event=>setMfaCode(event.target.value.replace(/\D/g,'').slice(0,6))}/>
          <Button type="button" className="company-primary-button" disabled={mfaBusy||mfaCode.length!==6}
            onClick={()=>void refreshActivationMfa()} variant="ghost">{mfaBusy?'Validando…':'Validar autenticador'}</Button>
          {mfaError&&<p className="company-form-error" role="alert">{mfaError}</p>}
        </div>}
      {activationNotice&&<p className="company-form-notice" role="status">{activationNotice}</p>}
      {activationError&&<p className="company-form-error" role="alert">{activationError}</p>}
      {readiness&&<p className="platform-caption">Contrato comercial é manual ou de teste.
        O sistema não confirma pagamentos, conciliação bancária ou emissão fiscal.
        A verificação é somente leitura; a ativação, quando autorizada, altera o estado da empresa e registra a decisão.</p>}
    </section>
    <section className="company-details-panel" aria-labelledby="owner-title">
      <div className="company-details-heading"><div><h2 id="owner-title">Responsável</h2><p>Quem responde pelo espaço em nome da empresa. A pessoa indicada confirma o vínculo no próprio acesso.</p></div>{company.ownerLink && <span className="company-status">{company.ownerLink.state === 'accepted' ? 'Vinculado' : company.ownerLink.state === 'pending' ? 'Aguardando aceite' : company.ownerLink.state === 'refused' ? 'Recusado' : 'Revogado'}</span>}</div>
      {company.ownerLink?.state === 'accepted' && <p className="company-owner-line">Responsável vinculado: <strong>{company.ownerLink.email}</strong>{company.ownerLink.resolvedAt && <> · confirmado em {companyDate(company.ownerLink.resolvedAt)}</>}</p>}
      {company.ownerLink?.state === 'pending' && <p className="company-owner-line">Aguardando aceite por <strong>{company.ownerLink.email}</strong> · indicado em {companyDate(company.ownerLink.createdAt)}</p>}
      {company.ownerLink?.state === 'refused' && <p className="company-owner-line">{company.ownerLink.email} recusou o vínculo{company.ownerLink.resolvedAt && <> em {companyDate(company.ownerLink.resolvedAt)}</>}.</p>}
      {company.ownerLink?.state === 'revoked' && <p className="company-owner-line">O vínculo anterior com {company.ownerLink.email} foi revogado.</p>}
      {canOwner && (!company.ownerLink || ['refused', 'revoked'].includes(company.ownerLink.state)) && <form className="company-owner-form" onSubmit={event => void indicateOwner(event)}><Label htmlFor="owner-email">E-mail da pessoa responsável<Input id="owner-email" type="email" autoComplete="off" required maxLength={254} value={ownerEmail} onChange={event => setOwnerEmail(event.target.value)} disabled={ownerBusy} placeholder="nome@empresa.com.br"/></Label><p className="platform-caption">A pessoa precisa ter conta no Planora; se ainda não tiver, crie a conta antes de indicá-la.</p><Button className="company-primary-button" type="submit" disabled={ownerBusy} variant="ghost">{ownerBusy ? 'Registrando…' : 'Indicar responsável'}</Button></form>}
      {canOwner && company.ownerLink && ['pending', 'accepted'].includes(company.ownerLink.state) && (confirmRevoke ? <div className="company-form-notice" role="alert"><p>{company.ownerLink.state === 'accepted' ? 'Revogar o vínculo encerra o acesso da pessoa responsável a esta empresa.' : 'Revogar encerra esta indicação; uma nova indicação poderá ser feita.'}</p><div className="company-provision-actions"><Button className="company-secondary-button" type="button" disabled={ownerBusy} onClick={() => setConfirmRevoke(false)} variant="ghost">Manter</Button><Button className="company-primary-button" type="button" disabled={ownerBusy} onClick={() => void revokeOwner()} variant="ghost">{ownerBusy ? 'Revogando…' : 'Confirmar revogação'}</Button></div></div> : <div className="company-provision-actions"><Button className="company-secondary-button" type="button" disabled={ownerBusy} onClick={() => setConfirmRevoke(true)} variant="ghost">{company.ownerLink.state === 'accepted' ? 'Revogar vínculo' : 'Revogar indicação'}</Button></div>)}
      {ownerMessage && <p className="company-form-notice" role="status">{ownerMessage}</p>}
      {ownerError && <p className="company-form-error" role="alert">{ownerError}</p>}
      <p className="platform-caption">O espaço permanece pendente até o provisionamento concluir e a empresa ser ativada; o vínculo não libera o acesso por si só.</p>
    </section>
    <p className="platform-caption">O estado do espaço é apresentado separadamente de planos, assinaturas e provisionamento.</p>
  </>;
}
