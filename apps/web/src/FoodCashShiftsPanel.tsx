import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Bank,ArrowDown,ArrowUp,CheckCircle} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import {money} from './FoodDashboardUI';
import {useBranches,BranchPicker} from './FoodPeopleShared';
import {parseCashCents,getCashShifts,openCashShift,moveCashShift,closeCashShift,
  type CashShift,type FoodCashError} from './food-cash-api.mjs';
import './styles/food/cash-shifts.css';

export function FoodCashShiftsPanel({company}:{company:FoodCompany}){
  const {branches,branchId,setBranchId,error:branchError}=useBranches(company);
  const [shifts,setShifts]=useState<CashShift[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const [opening,setOpening]=useState('0');
  const [kind,setKind]=useState<'sangria'|'suprimento'>('suprimento');
  const [amount,setAmount]=useState('');
  const [note,setNote]=useState('');
  const [counted,setCounted]=useState('');
  const [confirmClose,setConfirmClose]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const openKey=useRef<{key:string;amount:number}|null>(null);
  const moveKey=useRef<{key:string;payload:string}|null>(null);
  const activeBranch=useRef(branchId);activeBranch.current=branchId;
  useEffect(()=>{
    if(!branchId){setLoading(false);return;}
    const controller=new AbortController();
    setLoading(true);setError('');
    getCashShifts(fetch,company,branchId,controller.signal).then(data=>{
      if(!controller.signal.aborted&&activeBranch.current===branchId){setShifts(data.shifts);setLoading(false);}
    }).catch(()=>{
      if(!controller.signal.aborted&&activeBranch.current===branchId){
        setShifts([]);setLoading(false);setError('Falha ao carregar turnos desta unidade.');}
    });
    return ()=>controller.abort();
  },[company,branchId,revision]);
  function changeBranch(id:string){
    setBranchId(id);setShifts([]);setLoading(true);setError('');setNotice('');
    setOpening('0');setAmount('');setNote('');setCounted('');setConfirmClose(false);
    openKey.current=null;moveKey.current=null;
  }
  const active=shifts.find(shift=>shift.status==='open');
  const recent=shifts.filter(shift=>shift.status==='closed');
  function showError(reason:unknown){
    const code=reason&&typeof reason==='object'&&'code'in reason?String((reason as FoodCashError).code):'';
    if(code==='SHIFT_ALREADY_OPEN')setError('Já existe um turno aberto nesta unidade. Atualize a lista.');
    else if(code==='INSUFFICIENT_CASH')setError('A sangria excede o dinheiro esperado em caixa.');
    else if(code==='SHIFT_CLOSED')setError('Este turno já foi fechado. Atualize antes de lançar outra movimentação.');
    else if(code==='CLOSE_CONFLICT')setError('Este fechamento já foi registrado com outra contagem. Verifique o turno antes de tentar novamente.');
    else setError('Operação incerta. Atualize e confira o turno antes de tentar novamente.');
  }
  async function begin(event:FormEvent){
    event.preventDefault();if(!branchId||busy||active)return;
    const openingCashCents=parseCashCents(opening);
    if(openingCashCents===null){setError('Informe o troco inicial em reais, ex.: 150,00.');return;}
    if(!openKey.current||openKey.current.amount!==openingCashCents)
      openKey.current={amount:openingCashCents,key:crypto.randomUUID()};
    setBusy(true);setError('');setNotice('');
    try{
      const result=await openCashShift(fetch,company,branchId,openingCashCents,openKey.current.key);
      if(activeBranch.current!==branchId)return;
      openKey.current=null;
      setNotice(result.replayed?'A tentativa anterior já havia sido registrada.':'Turno aberto. Entradas em dinheiro registradas durante este período serão associadas ao caixa.');
      setRevision(v=>v+1);
    }catch(reason){if(activeBranch.current===branchId)showError(reason);}
    finally{setBusy(false);}
  }
  async function move(event:FormEvent){
    event.preventDefault();if(!branchId||!active||busy)return;
    const amountCents=parseCashCents(amount);
    if(amountCents===null||amountCents<=0){setError('Informe um valor positivo de caixa.');return;}
    const payload=JSON.stringify({kind,amountCents,note:note.trim(),shiftId:active.id});
    if(!moveKey.current||moveKey.current.payload!==payload)
      moveKey.current={payload,key:crypto.randomUUID()};
    setBusy(true);setError('');setNotice('');
    try{
      const result=await moveCashShift(fetch,company,branchId,active.id,kind,amountCents,note.trim(),moveKey.current.key);
      if(activeBranch.current!==branchId)return;
      moveKey.current=null;setAmount('');setNote('');
      setNotice(result.replayed?'Movimento anterior recuperado.':'Movimento de '+money(amountCents)+' salvo, com saldo esperado de '+money(result.expectedCashCents)+'.');
      setRevision(v=>v+1);
    }catch(reason){if(activeBranch.current===branchId)showError(reason);}
    finally{setBusy(false);}
  }
  async function close(event:FormEvent){
    event.preventDefault();if(!branchId||!active||busy||!confirmClose)return;
    const countedCashCents=parseCashCents(counted);
    if(countedCashCents===null){setError('Informe quanto dinheiro foi contado fisicamente.');return;}
    setBusy(true);setError('');setNotice('');
    try{
      const result=await closeCashShift(fetch,company,branchId,active.id,countedCashCents);
      if(activeBranch.current!==branchId)return;
      setNotice(result.replayed?'Fechamento anterior recuperado.':'Turno fechado. Diferença entre contagem e esperado: '+money(result.totals.differenceCents??0)+'.');
      setConfirmClose(false);setCounted('');setRevision(v=>v+1);
    }catch(reason){if(activeBranch.current===branchId)showError(reason);}
    finally{setBusy(false);}
  }
  return <section className="fd-panel fd-cash-shifts">
    <div className="fd-panel-heading"><h2><Bank size={19}/> Caixa por turno</h2>
      <BranchPicker branches={branches} branchId={branchId} disabled={busy} onChange={changeBranch}/>
    </div>
    <p className="fd-demo-note">Controle apenas de dinheiro físico registrado pelo operador. Não comprova liquidação de Pix, cartão ou adquirente. Vendas feitas fora de um turno aberto não são atribuídas retroativamente.</p>
    {branchError&&<p role="alert" className="fd-inline-error">{branchError}</p>}
    {error&&<p role="alert" className="fd-inline-error">{error} <button className="fd-secondary" onClick={()=>setRevision(v=>v+1)} type="button">Atualizar</button></p>}
    {notice&&<p role="status" className="fd-real-feedback"><CheckCircle size={16}/>{notice}</p>}
    {loading?<p role="status">Carregando movimentos do caixa…</p>:!branchId?
      <p className="fd-inline-empty">Selecione uma unidade para gerenciar o caixa.</p>:
      !active?<form className="fd-cash-form" onSubmit={event=>void begin(event)}>
        <h3>Abrir turno</h3>
        <label>Troco inicial (R$)
          <input value={opening} inputMode="decimal" disabled={busy}
            onChange={event=>{setOpening(event.target.value);openKey.current=null;}} placeholder="0,00" required/>
        </label>
        <button type="submit" className="fd-primary" disabled={busy}>{busy?'Abrindo…':'Abrir caixa'}</button>
      </form>:
      <>
        <div className="fd-cash-stats">
          <div><small>Troco inicial</small><strong>{money(active.openingCashCents)}</strong></div>
          <div><small>Recebimentos em espécie</small><strong>{money(active.recordedCashCents)}</strong></div>
          <div><small>Suprimentos</small><strong>{money(active.supplyCents)}</strong></div>
          <div><small>Sangrias</small><strong>{money(active.withdrawCents)}</strong></div>
          <div><small>Estornos em dinheiro</small><strong>{money(active.refundCents??0)}</strong></div>
          <div className="fd-cash-expected"><small>Saldo esperado em caixa</small><strong>{money(active.expectedCashCents)}</strong></div>
        </div>
        <form className="fd-cash-form" onSubmit={event=>void move(event)}>
          <h3>Movimentar dinheiro</h3>
          <div className="fd-cash-movement-types">
            <button type="button" className={kind==='suprimento'?'is-selected':''}
              aria-pressed={kind==='suprimento'} disabled={busy}
              onClick={()=>{setKind('suprimento');moveKey.current=null;}}>
              <ArrowDown size={16}/> Suprimento
            </button>
            <button type="button" className={kind==='sangria'?'is-selected':''}
              aria-pressed={kind==='sangria'} disabled={busy}
              onClick={()=>{setKind('sangria');moveKey.current=null;}}>
              <ArrowUp size={16}/> Sangria
            </button>
          </div>
          <div className="fd-cash-inputs">
            <label>Valor (R$)<input inputMode="decimal" value={amount} placeholder="50,00" required
              disabled={busy} onChange={event=>{setAmount(event.target.value);moveKey.current=null;}}/></label>
            <label>Observação<input value={note} placeholder="Motivo do movimento" maxLength={120}
              disabled={busy} onChange={event=>{setNote(event.target.value);moveKey.current=null;}}/></label>
          </div>
          <button type="submit" className="fd-secondary" disabled={busy}>{busy?'Salvando…':'Registrar movimento'}</button>
        </form>
        <form className="fd-cash-form" onSubmit={event=>void close(event)}>
          <h3>Fechar turno</h3>
          <label>Dinheiro contado fisicamente (R$)
            <input inputMode="decimal" value={counted} placeholder="0,00" required
              disabled={busy} onChange={event=>{setCounted(event.target.value);setConfirmClose(false);}}/>
          </label>
          {parseCashCents(counted)!==null&&
            <p className="fd-demo-note">Diferença prevista: {money((parseCashCents(counted)??0)-active.expectedCashCents)}</p>}
          {!confirmClose?<button type="button" className="fd-secondary" disabled={busy||parseCashCents(counted)===null}
            onClick={()=>setConfirmClose(true)}>Conferir fechamento</button>:
            <div className="fd-cash-confirm">
              <p>Confirma a contagem física e encerra o turno? O lançamento não movimenta dinheiro bancário e não pode ser editado depois.</p>
              <button className="fd-primary" type="submit" disabled={busy}>{busy?'Fechando…':'Confirmar fechamento'}</button>
              <button className="fd-secondary" type="button" disabled={busy} onClick={()=>setConfirmClose(false)}>Revisar</button>
            </div>}
        </form>
      </>}
    {recent.length>0&&<details className="fd-cash-history">
      <summary>Turnos encerrados ({recent.length})</summary>
      <ul className="fd-inset-list">{recent.map(shift=><li className="fd-inset-row" key={shift.id}>
        <div className="fd-inset-main"><strong>{new Date(shift.openedAt).toLocaleString('pt-BR')}</strong>
          <small>Esperado {money(shift.expectedCashCents)} · Contado {money(shift.countedCashCents??0)}</small></div>
        <div className="fd-inset-side"><b>Diferença {money(shift.differenceCents??0)}</b></div>
      </li>)}</ul>
    </details>}
  </section>;
}
