import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { useEffect, useRef, useState, type FormEvent, type HTMLInputTypeAttribute } from 'react';
import type { CompanyDetails } from './platform-company-data';
import { prepareCompanyAttempt, findCompanyAttempt, finishCompanyAttempt } from './company-attempt.mjs';
import { buildQuickFoodCompany, foodSegmentsFromCatalog } from './platform-company-quick.mjs';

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

export default function PlatformCompanyCreate({viewerId, draftStore, catalog, catalogAllowed, catalogError, reloadCatalog, onAccessChange, directoryAllowed, editing, quick = false, onClose, onCreated}: {
  viewerId: string; draftStore:CompanyDraftStore; catalog: Catalog[] | null; catalogAllowed: boolean; catalogError: boolean; reloadCatalog: () => void; onAccessChange: () => void; directoryAllowed: boolean; editing?: CompanyDetails; quick?: boolean; onClose?: () => void; onCreated?: () => void;
}) {
  const draftKey = quick ? 'create:food-quick' : companyDraftKey(editing);
  const savedDraft = draftStore.get(draftKey);
  const expectedVersion = useRef(savedDraft?.version ?? editing?.version ?? null);
  const draftOutdated = Boolean(editing && savedDraft && savedDraft.version !== editing.version);
  const [draft, setDraft] = useState<CompanyDraft>(() => savedDraft?.draft ?? (quick ? {...draftFor(),ecosystemId:'food',segmentName:''} : draftFor(editing)));
  const [step, setStep] = useState(() => savedDraft?.step ?? 0);
  const draftValue = useRef(draft); const stepValue = useRef(step);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState(() => draftOutdated ? 'Esta empresa mudou em outra sessão. Seu rascunho foi preservado para consulta; reabra os detalhes para editar a versão atual.' : '');
  const [issues, setIssues] = useState<{field: string; message: string}[]>([]);
  const [created, setCreated] = useState(false);
  const [createdCompany, setCreatedCompany] = useState<{tenantId:string;companyId:string} | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const createdRef = useRef(onCreated); createdRef.current = onCreated;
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
  const availableCatalog = editing ? catalog : catalog?.filter(item => item.id === 'food');
  const ecosystem = availableCatalog?.find(item => item.id === draft.ecosystemId);
  const foodSegments = foodSegmentsFromCatalog(catalog);
  const foodReady = foodSegments.length > 0 && foodSegments.includes(draft.segmentName);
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
        draftStore.delete(draftKey); setPendingAttempt(false); setUncertain(false);
        setCreatedCompany({tenantId:result.tenantId,companyId:result.companyId}); setCreated(true); createdRef.current?.(); return;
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
  useEffect(() => {
    if (!quick) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.querySelector<HTMLInputElement>('input[autocomplete="organization"]')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (submitting.current || recoveryBusy.current) return;
        event.preventDefault(); event.stopPropagation(); closeRef.current?.();
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]'))
        .filter(item => item.getClientRects().length > 0);
      if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = oldOverflow;
      previousFocus?.focus();
    };
  }, [quick]);
  function updateValues(values: Partial<CompanyDraft>) {
    const next = {...draftValue.current,...values}; draftValue.current = next; setDraft(next);
    draftStore.set(draftKey,{draft:next,step:stepValue.current,version:expectedVersion.current});
  }
  function changeStep(next: number) { stepValue.current = next; setStep(next); draftStore.set(draftKey,{draft:draftValue.current,step:next,version:expectedVersion.current}); }
  function update(key: keyof CompanyDraft, value: string) { updateValues({[key]:value}); setIssues(previous => previous.filter(issue => issue.field !== key)); }
  function field(label: string, key: keyof CompanyDraft, options: {type?: HTMLInputTypeAttribute; required?: boolean; max?: number; placeholder?: string; autoComplete?: string} = {}) {
    const problem = issues.find(issue => issue.field === key);
    return <Label className="company-form-field"><span>{label}{options.required && <i aria-hidden="true"> *</i>}</span><input type={options.type ?? 'text'} required={options.required} maxLength={options.max} placeholder={options.placeholder} autoComplete={options.autoComplete} value={draft[key]} onChange={event => update(key, event.target.value)} onInvalid={event => { const section = event.currentTarget.closest('details'); if (section) section.open = true; }} aria-invalid={Boolean(problem)} aria-describedby={problem ? `error-${key}` : undefined}/>{problem && <small id={`error-${key}`} role="alert">{problem.message}</small>}</Label>;
  }
  async function submit(event?: FormEvent<HTMLFormElement>, startNew = false) {
    event?.preventDefault(); if (!stale) setError('');
    if (!quick && step < 2) { changeStep(step + 1); return; }
    if (quick && !foodReady) { setError('Selecione um tipo de estabelecimento do Planora Food.'); return; }
    if (!editing && !quick && (draft.ecosystemId !== 'food' || !foodSegments.includes(draft.segmentName))) {
      changeStep(1); setError('Por enquanto, apenas estabelecimentos do Planora Food podem ser cadastrados.'); return;
    }
    if (submitting.current || recoveryBusy.current) return;
    const payload = JSON.stringify(editing ? {version:expectedVersion.current,data:draft} : quick ? buildQuickFoodCompany(draft) : draft);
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
      const data: {code?: string; issues?: {field:string;message:string}[]; status?: string; tenantId?: string; companyId?: string; version?: number} = await response.json();
      if (sequence !== submitSequence.current) return;
      if (response.status === 400) {
        try { await finishCompanyAttempt(window.sessionStorage,window.localStorage,attemptStorageKey,{key:attempt.key,viewerId},false); } catch { /* A resposta já confirmou que não houve alteração. */ }
        if (sequence !== submitSequence.current) return; setPendingAttempt(false); setUncertain(false); setIssues(Array.isArray(data.issues) ? data.issues : []);
        changeStep(data.code === 'INVALID_SEGMENT' ? 1 : 0);
        setError(data.code === 'INVALID_SEGMENT' ? 'O segmento selecionado não está mais disponível.' : 'Confira os dados informados e tente novamente.'); return;
      }
      if (response.status === 409) { try { await finishCompanyAttempt(window.sessionStorage,window.localStorage,attemptStorageKey,{key:attempt.key,viewerId},false); } catch { /* O conflito já foi confirmado pelo servidor. */ } if (sequence !== submitSequence.current) return; setPendingAttempt(false); setUncertain(false); if (data.code === 'VERSION_CONFLICT') { setStale(true); setError('Esta empresa foi alterada em outra sessão. Reabra o cadastro para trabalhar com a versão atual.'); } else setError('Já existe um cadastro com esse documento ou a solicitação está em conflito. Confira o diretório e os dados.'); return; }
      if (!response.ok || typeof data.companyId !== 'string' || (!editing && typeof data.tenantId !== 'string') || (editing ? typeof data.version !== 'number' : data.status !== 'pending')) throw new Error('resultado não confirmado');
      try { await finishCompanyAttempt(window.sessionStorage,window.localStorage,attemptStorageKey,{key:attempt.key,viewerId},true); } catch { /* A operação já foi confirmada; a referência pode ser reconciliada depois. */ }
      if (sequence !== submitSequence.current) return; draftStore.delete(draftKey); setPendingAttempt(false); setCreatedCompany(!editing ? {tenantId:data.tenantId!,companyId:data.companyId} : null); setCreated(true); setUncertain(false); createdRef.current?.();
    } catch { if (sequence === submitSequence.current) { setUncertain(true); setError('Não foi possível confirmar o resultado. Tente novamente com os mesmos dados para evitar duplicidade.'); } }
    finally { if (sequence === submitSequence.current) { submitting.current = false; setSaving(false); } }
  }
  if (quick) return <div className="company-quick-backdrop" onMouseDown={event => { if (event.currentTarget === event.target && !submitting.current && !recoveryBusy.current) onClose?.(); }}>
    <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="company-quick-title" aria-describedby="company-quick-description" className="company-quick-dialog">
      <div className="company-quick-topbar"><div className="company-quick-symbol" aria-hidden="true">✳</div><span>NOVA EMPRESA</span><Button type="button" className="company-quick-close" aria-label="Fechar criação de empresa" onClick={onClose} disabled={saving || recovering} variant="ghost">×</Button></div>
      {created ? <div className="company-quick-success" role="status">
        <span className="company-quick-success-mark" aria-hidden="true">✓</span>
        <p className="platform-eyebrow">CADASTRO CONFIRMADO</p><h2 id="company-quick-title">Empresa criada.</h2>
        <p id="company-quick-description">Empresa, unidade Matriz e preparação do Planora Food foram registradas. O ambiente aguarda a configuração do responsável e do plano para ser ativado.</p><div className="company-form-notice"><strong>Próximos passos</strong><p>1. Vincular o responsável e o plano. 2. Validar o provisionamento e aprovar a ativação com MFA. 3. Em Food → Configurações, preparar as seis mesas iniciais se desejar. Cardápio por QR Code permanece desligado até o gerente ativá-lo.</p></div>
        <div className="company-quick-success-actions">
          {directoryAllowed && createdCompany && <a className="company-quick-primary" href={`/app/empresas/${encodeURIComponent(createdCompany.tenantId)}/${encodeURIComponent(createdCompany.companyId)}`}>Ver empresa <span aria-hidden="true">↗</span></a>}
          <Button type="button" className="company-quick-secondary" onClick={onClose} variant="ghost">Concluir</Button>
        </div>
      </div> : <form className="company-quick-form" onSubmit={event => void submit(event)}>
        <header className="company-quick-heading"><span className="company-quick-kicker">PLANORA / SUPERADMIN</span><h2 id="company-quick-title">Criar empresa<span>.</span></h2>
          <p id="company-quick-description">Um cadastro simples. O resto, o Planora organiza.</p></header>
        <div className="company-quick-product"><span className="company-quick-product-icon" aria-hidden="true">✳</span><div><strong>Planora Food</strong><small>Restaurantes e operações de alimentação</small></div><span className="company-quick-selected">Disponível <span aria-hidden="true">✓</span></span></div>
        <div className="company-quick-upcoming">Outras plataformas serão adicionadas em breve.</div>
        {pendingAttempt && <div className="company-form-notice" role="status">
          {recovery === 'foreign' ? 'Uma tentativa anterior pertence a outro operador.' : recovery === 'invalid' ? 'A referência da tentativa anterior é inválida. Confira o diretório.' : recovery === 'checking' ? 'Verificando tentativa anterior…' : 'Há uma tentativa anterior sem resultado confirmado. Reutilize os mesmos dados ou cancele a tentativa antes de iniciar outra.'}
          {recovery === 'unavailable' && <Button type="button" onClick={()=>void reconcileAttempt('status')} disabled={recovering || saving} variant="ghost"> Verificar novamente</Button>}
          {(recovery === 'unknown' || recovery === 'unavailable') && <Button type="button" onClick={()=>void reconcileAttempt('cancel')} disabled={recovering || saving} variant="ghost"> Cancelar tentativa anterior</Button>}
        </div>}
        <div className="company-quick-fields">
          {field('Nome da empresa','name',{required:true,max:200,placeholder:'Ex.: Pizzaria do Centro',autoComplete:'organization'})}
          {field('E-mail de contato','email',{required:true,type:'email',max:254,placeholder:'contato@empresa.com.br',autoComplete:'email'})}
          <Label className="company-form-field"><span>Tipo de estabelecimento <i aria-hidden="true">*</i></span>
            <NativeSelect required value={draft.segmentName} onChange={event=>update('segmentName',event.target.value)} disabled={!foodSegments.length || saving}>
              <option value="">Selecione a atividade</option>{foodSegments.map(name => <option key={name} value={name}>{name}</option>)}
            </NativeSelect>{issues.find(issue=>issue.field==='segmentName') && <small role="alert">{issues.find(issue=>issue.field==='segmentName')?.message}</small>}
          </Label>
        </div>
        {(!catalogAllowed || catalogError || !catalog) ? <div className="company-form-notice" role={catalogError ? 'alert' : 'status'}>{catalogError ? 'Não foi possível carregar os tipos de estabelecimento.' : !catalogAllowed ? 'Seu acesso ao cadastro de produtos está indisponível.' : 'Carregando tipos de estabelecimento…'} <Button type="button" onClick={reloadCatalog} disabled={saving} variant="ghost">Recarregar</Button></div> : !foodSegments.length ? <div className="company-form-notice" role="alert">O Planora Food ainda não tem atividades disponíveis. <Button type="button" onClick={reloadCatalog} variant="ghost">Tentar novamente</Button></div> : null}
        <details className="company-quick-extra" open={issues.some(issue=>['phone','document'].includes(issue.field)) || undefined}><summary>Dados adicionais <span>Opcionais</span></summary><div className="company-quick-extra-grid">
          {field('Telefone','phone',{type:'tel',max:25,placeholder:'(17) 99999-9999',autoComplete:'tel'})}
          {field('CPF ou CNPJ','document',{max:20,placeholder:'Somente se disponível'})}
        </div></details>
        <div className="company-quick-auto"><span aria-hidden="true">✦</span><div><strong>Configuração automática</strong><small>Brasil · Real (BRL) · Português · São Paulo</small><small>Empresa, unidade Matriz e fila de preparação criadas juntas. A ativação exige aprovação.</small></div></div>
        {error && <p className="company-form-error" role="alert">{error}</p>}
        {duplicateReceipt && <div className="company-form-notice"><Button type="button" disabled={saving || recovering} onClick={()=>void submit(undefined,true)} variant="ghost">Criar outra empresa com os mesmos dados</Button></div>}
        <div className="company-quick-actions"><Button type="button" className="company-quick-secondary" onClick={onClose} disabled={saving || recovering} variant="ghost">Cancelar</Button>
          <Button type="submit" className="company-quick-primary" disabled={saving || recovering || !foodReady || !catalogAllowed || catalogError || stale} variant="ghost">
            {saving ? <><span className="company-quick-spinner" aria-hidden="true"/> Criando…</> : uncertain ? 'Verificar e tentar novamente' : 'Criar empresa'}<span aria-hidden="true">{saving ? '' : '→'}</span>
          </Button></div>
      </form>}
    </section>
  </div>;
  if (created) return <section className="company-create-success" role="status"><div className="company-create-success-icon" aria-hidden="true">✓</div><p className="platform-eyebrow">{editing ? 'ALTERAÇÃO REGISTRADA' : 'CADASTRO REGISTRADO'}</p><h1>{editing ? 'Dados atualizados.' : 'Empresa cadastrada.'}</h1><p>{editing ? 'As alterações foram salvas no cadastro da empresa.' : 'Os dados foram salvos. O ambiente permanece pendente até o provisionamento, o plano e o acesso do responsável estarem disponíveis.'}</p><a className="company-primary-link" href={detailHref}>{editing ? 'Voltar aos detalhes' : directoryAllowed ? 'Voltar ao diretório' : 'Voltar ao painel'}</a></section>;
  return <>
    <a className="platform-back" href={detailHref}>← {editing ? 'Voltar aos detalhes' : directoryAllowed ? 'Voltar para empresas' : 'Voltar ao painel'}</a>
    <div className="platform-intro"><div><p className="platform-eyebrow">{editing ? 'DADOS DA EMPRESA' : 'NOVO CADASTRO'}</p><h1>{editing ? 'Editar empresa' : 'Criar empresa'}</h1><p>{editing ? 'Atualize os dados cadastrais e revise antes de salvar.' : 'Comece pelos dados essenciais. A ativação acontecerá após o provisionamento.'}</p></div><span className="platform-version">{editing ? 'EDIÇÃO DE CADASTRO' : 'CADASTRO PENDENTE'}</span></div>
    <div className="company-create-layout"><aside className="company-steps" aria-label="Etapas do cadastro"><p>ETAPAS DO CADASTRO</p><ol>{['Identificação','Produto e segmento','Revisão'].map((label,index)=><li key={label} aria-current={step===index ? 'step' : undefined} className={step===index ? 'is-current' : index<step ? 'is-done' : ''}><span>{index+1}</span><div><strong>{label}</strong><small>{index===0 ? 'Dados da empresa' : index===1 ? 'Área de atuação' : 'Confira antes de salvar'}</small></div></li>)}</ol><div className="company-steps-note">{editing ? 'A edição do cadastro não altera a contratação de módulos ou planos.' : 'O responsável e o plano serão configurados quando essas etapas estiverem disponíveis.'}</div></aside>
      <form className="company-create-form" onSubmit={event => void submit(event)}>
        {pendingAttempt && <div className="company-form-notice" role="status">{recovery === 'foreign' ? 'A tentativa anterior pertence a outro operador. Ele precisa entrar nesta aba para resolvê-la.' : recovery === 'invalid' ? 'A referência da tentativa anterior não pôde ser lida. Confira o diretório antes de continuar.' : recovery === 'checking' ? 'Verificando uma tentativa anterior…' : 'Há uma tentativa anterior não confirmada. Você pode informar os mesmos dados e tentar novamente, ou cancelar a tentativa antes de começar outra.'} {recovery === 'unavailable' && <Button type="button" disabled={recovering || saving} onClick={()=>void reconcileAttempt('status')} variant="ghost">Verificar novamente</Button>} {(recovery === 'unknown' || recovery === 'unavailable') && <Button type="button" disabled={recovering || saving} onClick={()=>void reconcileAttempt('cancel')} variant="ghost">Cancelar tentativa anterior</Button>}</div>}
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
          {catalogUnavailable && keepExistingProduct ? <div className="company-form-notice">O produto e o segmento atuais serão mantidos: <strong>{draft.segmentName}</strong>. {catalogError && catalogAllowed && <Button type="button" onClick={reloadCatalog} variant="ghost">Tentar carregar catálogo</Button>}</div> : !catalogAllowed ? <div className="company-form-notice">Seu perfil precisa de acesso ao catálogo para selecionar um produto.</div> : catalogError ? <div className="company-form-notice" role="alert">Não foi possível carregar os produtos. <Button type="button" onClick={reloadCatalog} variant="ghost">Tentar novamente</Button></div> : catalog === null ? <div className="company-form-notice" role="status">Carregando produtos…</div> : <div className="company-fields">
            <Label className="company-form-field"><span>Produto <i aria-hidden="true">*</i></span><NativeSelect required value={draft.ecosystemId} onChange={event => { const value=event.target.value; updateValues({ecosystemId:value,segmentName:''}); }}><option value="">Selecione um produto</option>{availableCatalog?.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</NativeSelect></Label>
            <Label className="company-form-field"><span>Segmento <i aria-hidden="true">*</i></span><NativeSelect required value={draft.segmentName} disabled={!ecosystem} onChange={event=>update('segmentName',event.target.value)}><option value="">Selecione um segmento</option>{ecosystem?.segments.map(segment=><option key={segment.name} value={segment.name}>{segment.name}</option>)}</NativeSelect></Label>
          </div>}
          <div className="company-form-notice">{editing ? 'Alterar o segmento não modifica módulos ou planos automaticamente.' : 'A escolha identifica o segmento. Módulos operacionais serão habilitados somente durante o provisionamento.'}</div>
        </> : <><header><p className="platform-eyebrow">ETAPA 03</p><h2>Revise o cadastro</h2><p>Confira as informações antes de salvar.</p></header><dl className="company-review"><div><dt>Nome fantasia</dt><dd>{draft.name}</dd></div><div><dt>Razão social</dt><dd>{draft.legalName || 'Não informada'}</dd></div><div><dt>CPF ou CNPJ</dt><dd>{draft.document || 'Não informado'}</dd></div><div><dt>E-mail corporativo</dt><dd>{draft.email}</dd></div>{draft.phone && <div><dt>Telefone</dt><dd>{draft.phone}</dd></div>}{draft.whatsapp && <div><dt>WhatsApp</dt><dd>{draft.whatsapp}</dd></div>}{draft.website && <div><dt>Site</dt><dd>{draft.website}</dd></div>}{draft.stateRegistration && <div><dt>Inscrição estadual</dt><dd>{draft.stateRegistration}</dd></div>}{draft.municipalRegistration && <div><dt>Inscrição municipal</dt><dd>{draft.municipalRegistration}</dd></div>}{draft.address && <div><dt>Endereço</dt><dd>{draft.address}</dd></div>}{draft.postalCode && <div><dt>CEP</dt><dd>{draft.postalCode}</dd></div>}<div><dt>Produto</dt><dd>{ecosystem?.name ?? (draft.ecosystemId ? 'Produto associado' : 'Não informado')}</dd></div><div><dt>Segmento</dt><dd>{draft.segmentName}</dd></div><div><dt>Região</dt><dd>{draft.city ? `${draft.city}, ` : ''}{draft.state ? `${draft.state}, ` : ''}{draft.country} · {draft.timezone}</dd></div><div><dt>Moeda e idioma</dt><dd>{draft.currency} · {draft.locale}</dd></div></dl><div className="company-form-notice"><strong>O que acontece ao salvar</strong><p>{editing ? 'Os dados cadastrais serão atualizados e a alteração será registrada.' : 'A empresa ficará pendente. Responsável, plano, convite e ativação serão tratados nas próximas etapas.'}</p></div></>}
        {error && <p className="company-form-error" role="alert">{error} {stale && <a href={detailHref}>Reabrir detalhes</a>}</p>}
        {duplicateReceipt && !stale && <div className="company-form-notice"><Button type="button" disabled={saving || recovering} onClick={()=>void submit(undefined,true)} variant="ghost">Criar outra mesmo assim</Button>{directoryAllowed && <> · <a href="/app/empresas">Consultar empresas</a></>}</div>}
        <div className="company-create-actions"><Button className="company-secondary-button" type="button" onClick={()=>changeStep(step-1)} disabled={step===0 || saving || uncertain} variant="ghost">Voltar</Button><Button className="company-primary-button" type="submit" disabled={saving || recovering || (step===2 && stale) || (step===1 && catalogUnavailable && !keepExistingProduct)} variant="ghost">{saving ? 'Salvando…' : step===2 ? uncertain ? 'Tentar novamente' : editing ? 'Salvar alterações' : 'Salvar cadastro' : 'Continuar'}</Button></div>
      </form>
    </div>
  </>;
}
