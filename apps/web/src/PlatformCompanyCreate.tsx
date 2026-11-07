import { useEffect, useRef, useState, type FormEvent, type HTMLInputTypeAttribute } from 'react';
import type { CompanyDetails } from './platform-company-data';
import { prepareCompanyAttempt, findCompanyAttempt, finishCompanyAttempt } from './company-attempt.mjs';

type Catalog = { id: string; name: string; segments: {name: string}[] };
export type CompanyDraft = {
  name: string; legalName: string; document: string; email: string; phone: string; whatsapp: string; website: string;
  stateRegistration: string; municipalRegistration: string; address: string; city: string; state: string; postalCode: string;
  country: string; timezone: string; currency: string; locale: string; ecosystemId: string; segmentName: string;
};
export type CompanyDraftStore = Map<string, {draft:CompanyDraft;step:number;version:number | null}>;
export function companyDraftKey(company?: CompanyDetails): string { return company ? `update:${company.tenantId}:${company.id}` : 'create'; }
const initialDraft: CompanyDraft = {name:'', legalName:'', document:'', email:'', phone:'', whatsapp:'', website:'', stateRegistration:'', municipalRegistration:'',
  address:'', city:'', state:'', postalCode:'', country:'BR', timezone:'America/Sao_Paulo', currency:'BRL', locale:'pt-BR', ecosystemId:'', segmentName:''};
function draftFor(company?: CompanyDetails): CompanyDraft {
  const draft = {...initialDraft};
  if (company) for (const key of Object.keys(draft) as (keyof CompanyDraft)[]) {
    const value = company[key]; if (typeof value === 'string') draft[key] = value;
  }
  return draft;
}

export default function PlatformCompanyCreate({viewerId, draftStore, catalog, catalogAllowed, catalogError, reloadCatalog, onAccessChange, directoryAllowed, editing}: {
  viewerId: string; draftStore:CompanyDraftStore; catalog: Catalog[] | null; catalogAllowed: boolean; catalogError: boolean; reloadCatalog: () => void; onAccessChange: () => void; directoryAllowed: boolean; editing?: CompanyDetails;
}) {
  const draftKey = companyDraftKey(editing);
  const savedDraft = draftStore.get(draftKey);
  const expectedVersion = useRef(savedDraft?.version ?? editing?.version ?? null);
  const draftOutdated = Boolean(editing && savedDraft && savedDraft.version !== editing.version);
  const [draft, setDraft] = useState<CompanyDraft>(() => savedDraft?.draft ?? draftFor(editing));
  const [step, setStep] = useState(() => savedDraft?.step ?? 0);
  const draftValue = useRef(draft); const stepValue = useRef(step);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState(() => draftOutdated ? 'Esta empresa mudou em outra sessão. Seu rascunho foi preservado para consulta; reabra os detalhes para editar a versão atual.' : '');
  const [issues, setIssues] = useState<{field: string; message: string}[]>([]);
  const [created, setCreated] = useState(false);
  const [stale, setStale] = useState(draftOutdated);
  const [duplicateReceipt, setDuplicateReceipt] = useState(false);
  const [recovery, setRecovery] = useState<'checking' | 'unknown' | 'foreign' | 'invalid' | 'unavailable'>('checking');
  const [recovering, setRecovering] = useState(false);
  const submitting = useRef(false);
  const recoveryBusy = useRef(false);
  const recoverySequence = useRef(0);
  const submitSequence = useRef(0);
  const accessChange = useRef(onAccessChange); accessChange.current = onAccessChange;
  const attemptScope = editing ? `planora.company.update.${editing.tenantId}.${editing.id}` : 'planora.company.create.attempt';
  const attemptStorageKey = `${attemptScope}:actor:${encodeURIComponent(viewerId)}`;
  const [pendingAttempt, setPendingAttempt] = useState(() => { try { return Boolean(findCompanyAttempt(window.sessionStorage,window.localStorage,attemptStorageKey,viewerId)); } catch { return true; } });
  const detailHref = editing ? `/app/empresas/${encodeURIComponent(editing.tenantId)}/${encodeURIComponent(editing.id)}` : directoryAllowed ? '/app/empresas' : '/app';
  const ecosystem = catalog?.find(item => item.id === draft.ecosystemId);
  const keepExistingProduct = Boolean(editing?.ecosystemId && editing.segmentName && draft.ecosystemId === editing.ecosystemId && draft.segmentName === editing.segmentName);
  const catalogUnavailable = !catalogAllowed || catalogError || catalog === null;
  async function reconcileAttempt(action: 'status' | 'cancel', signal?: AbortSignal) {
    if (recoveryBusy.current || submitting.current) return;
    const sequence = ++recoverySequence.current;
    recoveryBusy.current = true; setRecovering(true);
    try {
      let previous;
      try {
        previous = findCompanyAttempt(window.sessionStorage, window.localStorage, attemptStorageKey, viewerId);
      } catch { if (sequence === recoverySequence.current) setRecovery('invalid'); return; }
      if (!previous) { setPendingAttempt(false); return; }
      if (previous.viewerId !== viewerId) { setRecovery('foreign'); return; }
      const response = await fetch(`/api/platform/company-attempts/${editing ? 'update' : 'create'}/${encodeURIComponent(previous.key)}`, {
        method:'POST', credentials:'include', headers:{'content-type':'application/json','x-planora-actor':viewerId}, body:JSON.stringify({action}), signal,
      });
      if (signal?.aborted) return;
      if ([401,403,428].includes(response.status)) { setRecovery('unavailable'); accessChange.current(); return; }
      if (!response.ok) throw new Error('indisponível');
      const result: {state?:string;tenantId?:string;companyId?:string} = await response.json();
      if (signal?.aborted || sequence !== recoverySequence.current) return;
      if (result.state === 'completed') {
        if (!result.tenantId || !result.companyId || (editing && (result.tenantId !== editing.tenantId || result.companyId !== editing.id))) throw new Error('resultado incompatível');
        await finishCompanyAttempt(window.sessionStorage, window.localStorage, attemptStorageKey, previous, true);
        if (sequence !== recoverySequence.current) return;
        draftStore.delete(draftKey); setPendingAttempt(false); setUncertain(false); setCreated(true); return;
      }
      if (result.state === 'cancelled') { await finishCompanyAttempt(window.sessionStorage, window.localStorage, attemptStorageKey, previous, false); if (sequence !== recoverySequence.current) return; setPendingAttempt(Boolean(findCompanyAttempt(window.sessionStorage,window.localStorage,attemptStorageKey,viewerId))); setRecovery('unknown'); setUncertain(false); if (!stale) setError(''); return; }
      if (result.state !== 'unknown') throw new Error('resultado inválido');
      setRecovery('unknown');
    } catch (cause) { if (sequence === recoverySequence.current && !(cause instanceof DOMException && cause.name === 'AbortError')) setRecovery('unavailable'); }
    finally { if (sequence === recoverySequence.current) { recoveryBusy.current = false; setRecovering(false); } }
  }
  useEffect(() => {
    if (!pendingAttempt || saving) return;
    const controller = new AbortController();
    void reconcileAttempt('status', controller.signal);
    return () => { controller.abort(); recoverySequence.current++; recoveryBusy.current = false; };
  }, [pendingAttempt, saving, viewerId, attemptStorageKey]);
  useEffect(() => () => { recoverySequence.current++; submitSequence.current++; }, []);
  function updateValues(values: Partial<CompanyDraft>) {
    const next = {...draftValue.current,...values}; draftValue.current = next; setDraft(next);
    draftStore.set(draftKey,{draft:next,step:stepValue.current,version:expectedVersion.current});
  }
  function changeStep(next: number) { stepValue.current = next; setStep(next); draftStore.set(draftKey,{draft:draftValue.current,step:next,version:expectedVersion.current}); }
  function update(key: keyof CompanyDraft, value: string) { updateValues({[key]:value}); setIssues(previous => previous.filter(issue => issue.field !== key)); }
  function field(label: string, key: keyof CompanyDraft, options: {type?: HTMLInputTypeAttribute; required?: boolean; max?: number; placeholder?: string; autoComplete?: string} = {}) {
    const problem = issues.find(issue => issue.field === key);
    return <label className="company-form-field"><span>{label}{options.required && <i aria-hidden="true"> *</i>}</span><input type={options.type ?? 'text'} required={options.required} maxLength={options.max} placeholder={options.placeholder} autoComplete={options.autoComplete} value={draft[key]} onChange={event => update(key, event.target.value)} onInvalid={event => { const section = event.currentTarget.closest('details'); if (section) section.open = true; }} aria-invalid={Boolean(problem)} aria-describedby={problem ? `error-${key}` : undefined}/>{problem && <small id={`error-${key}`} role="alert">{problem.message}</small>}</label>;
  }
  async function submit(event?: FormEvent<HTMLFormElement>, startNew = false) {
    event?.preventDefault(); if (!stale) setError('');
    if (step < 2) { changeStep(step + 1); return; }
    if (submitting.current || recoveryBusy.current) return;
    const payload = JSON.stringify(editing ? {version:expectedVersion.current,data:draft} : draft);
    const sequence = ++submitSequence.current;
    submitting.current = true; setSaving(true);
    try {
      let attempt;
      try { attempt = await prepareCompanyAttempt(window.localStorage, attemptStorageKey, payload, viewerId, undefined, window.sessionStorage, startNew); }
      catch { setError('Não foi possível recuperar ou guardar a referência desta tentativa. Confira o diretório antes de iniciar outro cadastro.'); return; }
      if (sequence !== submitSequence.current) return;
      if (attempt.kind === 'other-user') { setRecovery('foreign'); setError('A tentativa anterior pertence a outro operador. Peça para ele acessá-la e resolver o resultado.'); return; }
      if (attempt.kind === 'mismatch') { setError('Existe uma tentativa anterior não confirmada com outros dados. Para evitar duplicidade, informe exatamente os dados anteriores e tente novamente.'); return; }
      if (attempt.kind === 'completed') { setDuplicateReceipt(true); setError('Uma solicitação anterior com estes mesmos dados já foi concluída. Confira o diretório ou confirme que deseja criar outra.'); return; }
      setDuplicateReceipt(false);
      setPendingAttempt(true);
      const url = editing ? `/api/platform/companies/${encodeURIComponent(editing.tenantId)}/${encodeURIComponent(editing.id)}` : '/api/platform/companies';
      const response = await fetch(url, {method:editing ? 'PATCH' : 'POST', credentials:'include', headers:{'content-type':'application/json','idempotency-key':attempt.key,'x-planora-actor':viewerId}, body:payload});
      if (sequence !== submitSequence.current) return;
      if ([401,403,428].includes(response.status)) { setError('Seu acesso mudou. Verificando novamente…'); onAccessChange(); return; }
      const data: {code?: string; issues?: {field:string;message:string}[]; status?: string; companyId?: string; version?: number} = await response.json();
      if (sequence !== submitSequence.current) return;
      if (response.status === 400) {
        try { await finishCompanyAttempt(window.sessionStorage,window.localStorage,attemptStorageKey,{key:attempt.key,viewerId},false); } catch { /* A resposta já confirmou que não houve alteração. */ }
        if (sequence !== submitSequence.current) return; setPendingAttempt(false); setUncertain(false); setIssues(Array.isArray(data.issues) ? data.issues : []);
        changeStep(data.code === 'INVALID_SEGMENT' ? 1 : 0);
        setError(data.code === 'INVALID_SEGMENT' ? 'O segmento selecionado não está mais disponível.' : 'Confira os dados informados e tente novamente.'); return;
      }
      if (response.status === 409) { try { await finishCompanyAttempt(window.sessionStorage,window.localStorage,attemptStorageKey,{key:attempt.key,viewerId},false); } catch { /* O conflito já foi confirmado pelo servidor. */ } if (sequence !== submitSequence.current) return; setPendingAttempt(false); setUncertain(false); if (data.code === 'VERSION_CONFLICT') { setStale(true); setError('Esta empresa foi alterada em outra sessão. Reabra o cadastro para trabalhar com a versão atual.'); } else setError('Já existe um cadastro com esse documento ou a solicitação está em conflito. Confira o diretório e os dados.'); return; }
      if (!response.ok || typeof data.companyId !== 'string' || (editing ? typeof data.version !== 'number' : data.status !== 'pending')) throw new Error('resultado não confirmado');
      try { await finishCompanyAttempt(window.sessionStorage,window.localStorage,attemptStorageKey,{key:attempt.key,viewerId},true); } catch { /* A operação já foi confirmada; a referência pode ser reconciliada depois. */ }
      if (sequence !== submitSequence.current) return; draftStore.delete(draftKey); setPendingAttempt(false); setCreated(true); setUncertain(false);
    } catch { if (sequence === submitSequence.current) { setUncertain(true); setError('Não foi possível confirmar o resultado. Tente novamente com os mesmos dados para evitar duplicidade.'); } }
    finally { if (sequence === submitSequence.current) { submitting.current = false; setSaving(false); } }
  }
  if (created) return <section className="company-create-success" role="status"><div className="company-create-success-icon" aria-hidden="true">✓</div><p className="platform-eyebrow">{editing ? 'ALTERAÇÃO REGISTRADA' : 'CADASTRO REGISTRADO'}</p><h1>{editing ? 'Dados atualizados.' : 'Empresa cadastrada.'}</h1><p>{editing ? 'As alterações foram salvas no cadastro da empresa.' : 'Os dados foram salvos. O ambiente permanece pendente até o provisionamento, o plano e o acesso do responsável estarem disponíveis.'}</p><a className="company-primary-link" href={detailHref}>{editing ? 'Voltar aos detalhes' : directoryAllowed ? 'Voltar ao diretório' : 'Voltar ao painel'}</a></section>;
  return <>
    <a className="platform-back" href={detailHref}>← {editing ? 'Voltar aos detalhes' : directoryAllowed ? 'Voltar para empresas' : 'Voltar ao painel'}</a>
    <div className="platform-intro"><div><p className="platform-eyebrow">{editing ? 'DADOS DA EMPRESA' : 'NOVO CADASTRO'}</p><h1>{editing ? 'Editar empresa' : 'Criar empresa'}</h1><p>{editing ? 'Atualize os dados cadastrais e revise antes de salvar.' : 'Comece pelos dados essenciais. A ativação acontecerá após o provisionamento.'}</p></div><span className="platform-version">{editing ? 'EDIÇÃO DE CADASTRO' : 'CADASTRO PENDENTE'}</span></div>
    <div className="company-create-layout"><aside className="company-steps" aria-label="Etapas do cadastro"><p>ETAPAS DO CADASTRO</p><ol>{['Identificação','Produto e segmento','Revisão'].map((label,index)=><li key={label} aria-current={step===index ? 'step' : undefined} className={step===index ? 'is-current' : index<step ? 'is-done' : ''}><span>{index+1}</span><div><strong>{label}</strong><small>{index===0 ? 'Dados da empresa' : index===1 ? 'Área de atuação' : 'Confira antes de salvar'}</small></div></li>)}</ol><div className="company-steps-note">{editing ? 'A edição do cadastro não altera a contratação de módulos ou planos.' : 'O responsável e o plano serão configurados quando essas etapas estiverem disponíveis.'}</div></aside>
      <form className="company-create-form" onSubmit={event => void submit(event)}>
        {pendingAttempt && <div className="company-form-notice" role="status">{recovery === 'foreign' ? 'A tentativa anterior pertence a outro operador. Ele precisa entrar nesta aba para resolvê-la.' : recovery === 'invalid' ? 'A referência da tentativa anterior não pôde ser lida. Confira o diretório antes de continuar.' : recovery === 'checking' ? 'Verificando uma tentativa anterior…' : 'Há uma tentativa anterior não confirmada. Você pode informar os mesmos dados e tentar novamente, ou cancelar a tentativa antes de começar outra.'} {recovery === 'unavailable' && <button type="button" disabled={recovering || saving} onClick={()=>void reconcileAttempt('status')}>Verificar novamente</button>} {(recovery === 'unknown' || recovery === 'unavailable') && <button type="button" disabled={recovering || saving} onClick={()=>void reconcileAttempt('cancel')}>Cancelar tentativa anterior</button>}</div>}
        {step === 0 ? <><header><p className="platform-eyebrow">ETAPA 01</p><h2>Identificação</h2><p>Informe os dados principais. Campos com * são obrigatórios.</p></header><div className="company-fields">
          {field('Nome fantasia','name',{required:true,max:200,autoComplete:'organization'})}{field('Razão social','legalName',{max:200})}
          {field('CPF ou CNPJ','document',{max:20,placeholder:'Números ou CNPJ com letras'})}{field('E-mail corporativo','email',{type:'email',required:true,max:254,autoComplete:'email'})}
          {field('Telefone','phone',{type:'tel',max:25,placeholder:'(00) 00000-0000'})}{field('WhatsApp','whatsapp',{type:'tel',max:25})}
          {field('País (código ISO)','country',{required:true,max:2})}
          {field('Fuso horário','timezone',{required:true,max:100})}{field('Moeda','currency',{required:true,max:3})}{field('Idioma','locale',{required:true,max:35})}
        </div><details className="company-optional" open={issues.some(issue=>['website','stateRegistration','municipalRegistration','address','city','state','postalCode'].includes(issue.field)) || undefined}><summary>Adicionar dados complementares <span>opcional</span></summary><div className="company-fields">
          {field('Site','website',{type:'url',max:2048,placeholder:'https://'})}{field('Inscrição estadual','stateRegistration',{max:40})}
          {field('Inscrição municipal','municipalRegistration',{max:40})}{field('Endereço','address',{max:300,autoComplete:'street-address'})}
          {field('Cidade','city',{max:120,autoComplete:'address-level2'})}{field('Estado','state',{max:80,autoComplete:'address-level1'})}{field('CEP','postalCode',{max:20,autoComplete:'postal-code'})}
        </div></details></> : step === 1 ? <><header><p className="platform-eyebrow">ETAPA 02</p><h2>Produto e segmento</h2><p>Selecione a área em que a empresa atua.</p></header>
          {catalogUnavailable && keepExistingProduct ? <div className="company-form-notice">O produto e o segmento atuais serão mantidos: <strong>{draft.segmentName}</strong>. {catalogError && catalogAllowed && <button type="button" onClick={reloadCatalog}>Tentar carregar catálogo</button>}</div> : !catalogAllowed ? <div className="company-form-notice">Seu perfil precisa de acesso ao catálogo para selecionar um produto.</div> : catalogError ? <div className="company-form-notice" role="alert">Não foi possível carregar os produtos. <button type="button" onClick={reloadCatalog}>Tentar novamente</button></div> : catalog === null ? <div className="company-form-notice" role="status">Carregando produtos…</div> : <div className="company-fields">
            <label className="company-form-field"><span>Produto <i aria-hidden="true">*</i></span><select required value={draft.ecosystemId} onChange={event => { const value=event.target.value; updateValues({ecosystemId:value,segmentName:''}); }}><option value="">Selecione um produto</option>{catalog.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="company-form-field"><span>Segmento <i aria-hidden="true">*</i></span><select required value={draft.segmentName} disabled={!ecosystem} onChange={event=>update('segmentName',event.target.value)}><option value="">Selecione um segmento</option>{ecosystem?.segments.map(segment=><option key={segment.name} value={segment.name}>{segment.name}</option>)}</select></label>
          </div>}
          <div className="company-form-notice">{editing ? 'Alterar o segmento não modifica módulos ou planos automaticamente.' : 'A escolha identifica o segmento. Módulos operacionais serão habilitados somente durante o provisionamento.'}</div>
        </> : <><header><p className="platform-eyebrow">ETAPA 03</p><h2>Revise o cadastro</h2><p>Confira as informações antes de salvar.</p></header><dl className="company-review"><div><dt>Nome fantasia</dt><dd>{draft.name}</dd></div><div><dt>Razão social</dt><dd>{draft.legalName || 'Não informada'}</dd></div><div><dt>CPF ou CNPJ</dt><dd>{draft.document || 'Não informado'}</dd></div><div><dt>E-mail corporativo</dt><dd>{draft.email}</dd></div>{draft.phone && <div><dt>Telefone</dt><dd>{draft.phone}</dd></div>}{draft.whatsapp && <div><dt>WhatsApp</dt><dd>{draft.whatsapp}</dd></div>}{draft.website && <div><dt>Site</dt><dd>{draft.website}</dd></div>}{draft.stateRegistration && <div><dt>Inscrição estadual</dt><dd>{draft.stateRegistration}</dd></div>}{draft.municipalRegistration && <div><dt>Inscrição municipal</dt><dd>{draft.municipalRegistration}</dd></div>}{draft.address && <div><dt>Endereço</dt><dd>{draft.address}</dd></div>}{draft.postalCode && <div><dt>CEP</dt><dd>{draft.postalCode}</dd></div>}<div><dt>Produto</dt><dd>{ecosystem?.name ?? (draft.ecosystemId ? 'Produto associado' : 'Não informado')}</dd></div><div><dt>Segmento</dt><dd>{draft.segmentName}</dd></div><div><dt>Região</dt><dd>{draft.city ? `${draft.city}, ` : ''}{draft.state ? `${draft.state}, ` : ''}{draft.country} · {draft.timezone}</dd></div><div><dt>Moeda e idioma</dt><dd>{draft.currency} · {draft.locale}</dd></div></dl><div className="company-form-notice"><strong>O que acontece ao salvar</strong><p>{editing ? 'Os dados cadastrais serão atualizados e a alteração será registrada.' : 'A empresa ficará pendente. Responsável, plano, convite e ativação serão tratados nas próximas etapas.'}</p></div></>}
        {error && <p className="company-form-error" role="alert">{error} {stale && <a href={detailHref}>Reabrir detalhes</a>}</p>}
        {duplicateReceipt && !stale && <div className="company-form-notice"><button type="button" disabled={saving || recovering} onClick={()=>void submit(undefined,true)}>Criar outra mesmo assim</button>{directoryAllowed && <> · <a href="/app/empresas">Consultar empresas</a></>}</div>}
        <div className="company-create-actions"><button className="company-secondary-button" type="button" onClick={()=>changeStep(step-1)} disabled={step===0 || saving || uncertain}>Voltar</button><button className="company-primary-button" type="submit" disabled={saving || recovering || (step===2 && stale) || (step===1 && catalogUnavailable && !keepExistingProduct)}>{saving ? 'Salvando…' : step===2 ? uncertain ? 'Tentar novamente' : editing ? 'Salvar alterações' : 'Salvar cadastro' : 'Continuar'}</button></div>
      </form>
    </div>
  </>;
}
