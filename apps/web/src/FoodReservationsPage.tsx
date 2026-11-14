import {useEffect,useRef,useState,type FormEvent} from 'react';
import {CalendarCheck,Plus,ArrowClockwise} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import {FoodHeading} from './FoodDashboardUI';
import {BranchPicker,useBranches} from './FoodPeopleShared';
import {getFoodTables,type FoodTable} from './food-tables-api.mjs';
import {createFoodReservation,getFoodReservations,rescheduleFoodReservation,
  transitionFoodReservation,type FoodReservation,type FoodReservationError} from './food-reservations-api.mjs';
import './styles/food/reservations.css';
import {foodContextKey,foodRequestPayload} from './food-context.mjs';
import {preparePendingFingerprint,clearPendingFingerprint,hasPendingFingerprint} from './food-pending-fingerprint.mjs';

const dateKey=(date:Date)=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),
  String(date.getDate()).padStart(2,'0')].join('-');
const inputDatetime=(date:Date)=>dateKey(date)+'T'+String(date.getHours()).padStart(2,'0')+
  ':'+String(date.getMinutes()).padStart(2,'0');
const localTime=(value:string)=>{const valueMs=new Date(value).getTime();return Number.isFinite(valueMs)
  ?inputDatetime(new Date(valueMs)):'';
};
const fromInput=(value:string)=>{const parsed=new Date(value);
  return value&&Number.isFinite(parsed.getTime())?parsed.toISOString():null;};
const errorText=(reason:unknown)=>{
  const code=reason&&typeof reason==='object'&&'code'in reason?String((reason as FoodReservationError).code):'';
  switch(code){
    case 'RESERVATION_CONFLICT':return 'Já existe uma reserva para essa mesa nesse intervalo. Escolha outro horário ou outra mesa.';
    case 'CAPACITY_EXCEEDED':return 'O número de pessoas ultrapassa a capacidade cadastrada da mesa.';
    case 'REVISION_CONFLICT':return 'A reserva foi alterada por outra pessoa. Atualize a lista antes de repetir.';
    case 'STATUS_CONFLICT':return 'Essa reserva não está mais ativa. Atualize a lista.';
    case 'INVALID_TIME':return 'Horário inválido: use um início futuro dentro dos próximos 366 dias e duração de até 8 horas.';
    case 'FORBIDDEN':return 'Seu acesso não permite gerenciar reservas desta unidade.';
    case 'IDEMPOTENCY_CONFLICT':return 'A tentativa já está vinculada a outra reserva. Confira a lista.';
    default:return 'Não foi possível confirmar a operação. Atualize a lista antes de tentar novamente.';
  }
};
const stateText:{[k:string]:string}={booked:'Confirmada',cancelled:'Cancelada',completed:'Atendida'};
const shownTime=(value:string,zone:string)=>new Intl.DateTimeFormat('pt-BR',{
  timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
type FormState={tableId:string;customerName:string;phone:string;partySize:number;
  startsAt:string;endsAt:string;notes:string};
const emptyForm:FormState={tableId:'',customerName:'',phone:'',partySize:2,
  startsAt:'',endsAt:'',notes:''};
export function FoodReservationsPage({company}:{company:FoodCompany}){
  const {branches,branchId,setBranchId,error:branchError}=useBranches(company);
  const [from,setFrom]=useState(dateKey(new Date()));
  const [days,setDays]=useState(14);
  const [tables,setTables]=useState<FoodTable[]>([]);
  const [list,setList]=useState<FoodReservation[]>([]);
  const [zone,setZone]=useState('America/Sao_Paulo');
  const [hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const [form,setForm]=useState<FormState>(emptyForm);
  const [createVisible,setCreateVisible]=useState(false);
  const [editing,setEditing]=useState<string|null>(null);
  const [changeTable,setChangeTable]=useState('');
  const [changeStart,setChangeStart]=useState('');
  const [changeEnd,setChangeEnd]=useState('');
  const [confirm,setConfirm]=useState('');
  const createKey=useRef<{payload:string;key:string}|null>(null);
  const activeBranch=useRef(branchId);activeBranch.current=branchId;
  useEffect(()=>{
    if(!branchId){setLoading(false);return;}
    const controller=new AbortController();setLoading(true);setError('');
    Promise.all([
      getFoodTables(fetch,company,branchId,controller.signal),
      getFoodReservations(fetch,company,branchId,from,days,controller.signal)
    ]).then(([tableData,reservationData])=>{
      if(controller.signal.aborted||activeBranch.current!==branchId)return;
      setTables(tableData.tables);setList(reservationData.reservations);
      setZone(reservationData.timezone);setHasMore(reservationData.hasMore);
      setLoading(false);
    }).catch(()=>{
      if(controller.signal.aborted||activeBranch.current!==branchId)return;
      setLoading(false);setError('Não foi possível carregar as reservas. Confirme seu acesso e tente novamente.');
    });
    return()=>controller.abort();
  },[company,branchId,days,from,revision]);
  const active=list.filter(item=>item.status==='booked'),inactive=list.filter(item=>item.status!=='booked');
  const currentStart=fromInput(form.startsAt),currentEnd=fromInput(form.endsAt);
  const canCreate=!!form.tableId&&form.customerName.trim().length>0&&form.partySize>=1&&form.partySize<=30
    &&!!currentStart&&!!currentEnd&&Date.parse(currentEnd)>Date.parse(currentStart)
    &&Date.parse(currentEnd)-Date.parse(currentStart)<=8*3600*1000;
  const refresh=()=>setRevision(v=>v+1);
  useEffect(()=>{
    if(!branchId)return;
    const scope=foodRequestPayload(foodContextKey(company,branchId),{operation:'reservation-create'});
    try{
      if(hasPendingFingerprint(window.localStorage,'reservation',scope))
        setNotice('Existe reserva com confirmação incerta neste navegador. Reinsira os dados originais para recuperar sem duplicar.');
    }catch{setError('Tentativa de reserva anterior inválida. Confira a agenda antes de cadastrar outra.');}
  },[company,branchId]);
  function selectBranch(id:string){
    setBranchId(id);setTables([]);setList([]);setError('');setNotice('');
    setEditing(null);setCreateVisible(false);setForm(emptyForm);setConfirm('');
    createKey.current=null;
  }
  function updateForm<K extends keyof FormState>(key:K,value:FormState[K]){
    setForm(prev=>({...prev,[key]:value}));setNotice('');createKey.current=null;
  }
  async function create(event:FormEvent){
    event.preventDefault();if(!canCreate||busy||!branchId||!currentStart||!currentEnd)return;
    const payload={tableId:form.tableId,customerName:form.customerName,phone:form.phone,
      partySize:form.partySize,startsAt:currentStart,endsAt:currentEnd,notes:form.notes};
    const fingerprint=JSON.stringify(payload);
    const scope=foodRequestPayload(foodContextKey(company,branchId),{operation:'reservation-create'});
    setBusy('create');setError('');setNotice('');
    try{
      const intent=await preparePendingFingerprint(window.localStorage,'reservation',scope,fingerprint,()=>crypto.randomUUID());
      createKey.current={payload:fingerprint,key:intent.key};
      const result=await createFoodReservation(fetch,company,branchId,payload,intent.key);
      clearPendingFingerprint(window.localStorage,'reservation',scope,intent.key);
      if(activeBranch.current!==branchId)return;
      setNotice(result.replayed?'Reserva anterior confirmada.':'Reserva cadastrada. Confira o horário com o cliente.');
      createKey.current=null;setForm(emptyForm);setCreateVisible(false);refresh();
    }catch(reason){
      if(reason&&typeof reason==='object'&&'code'in reason
        &&['RESERVATION_CONFLICT','CAPACITY_EXCEEDED','INVALID_RESERVATION'].includes(String(reason.code))){
        try{
          const saved=createKey.current;
          if(saved)clearPendingFingerprint(window.localStorage,'reservation',scope,saved.key);
        }catch{/* Keep uncertainty if storage cannot be checked. */}
      }
      if(activeBranch.current===branchId)
        setError('Reserva não confirmada ou dados divergentes. Confira a agenda e repita o cadastro original quando a conexão for incerta. '+errorText(reason));
    }
    finally{setBusy('');}
  }
  async function transition(item:FoodReservation,status:'cancelled'|'completed'){
    if(!branchId||busy||confirm!==item.id+':'+status)return;
    setBusy(item.id);setError('');setNotice('');
    try{
      const result=await transitionFoodReservation(fetch,company,branchId,item.id,status,item.revision);
      if(activeBranch.current!==branchId)return;
      setNotice(result.replayed?'A operação já havia sido confirmada.':
        status==='completed'?'Reserva marcada como atendida.':'Reserva cancelada. O horário ficou disponível.');
      setConfirm('');refresh();
    }catch(reason){if(activeBranch.current===branchId)setError(errorText(reason));}
    finally{setBusy('');}
  }
  function startEdit(item:FoodReservation){
    setEditing(item.id);setChangeTable(item.tableId);
    setChangeStart(localTime(item.startsAt));setChangeEnd(localTime(item.endsAt));
    setError('');setConfirm('');
  }
  async function reschedule(item:FoodReservation,event:FormEvent){
    event.preventDefault();if(busy||!branchId||editing!==item.id)return;
    const startsAt=fromInput(changeStart),endsAt=fromInput(changeEnd);
    if(!startsAt||!endsAt){setError('Informe horários válidos.');return;}
    setBusy(item.id);setError('');setNotice('');
    try{
      const result=await rescheduleFoodReservation(fetch,company,branchId,item.id,{
        tableId:changeTable,startsAt,endsAt,expectedRevision:item.revision
      });
      if(activeBranch.current!==branchId)return;
      setNotice(result.replayed?'Horário já estava atualizado.':'Reserva remarcada com sucesso.');
      setEditing(null);refresh();
    }catch(reason){if(activeBranch.current===branchId)setError(errorText(reason));}
    finally{setBusy('');}
  }
  return <>
    <FoodHeading title="Reservas" description="Agenda de mesas por unidade, com confirmação manual e proteção contra horários sobrepostos.">
      <BranchPicker branches={branches} branchId={branchId} onChange={selectBranch} disabled={!!busy}/>
    </FoodHeading>
    <section className="fd-panel fd-reservations">
      <p className="fd-demo-note">Agenda interna da equipe. Uma reserva não bloqueia automaticamente a abertura de mesa, não confirma presença nem cobra o cliente. Horários são exibidos no fuso cadastrado da empresa ({zone}); o formulário interpreta o horário no fuso local deste dispositivo.</p>
      {branchError&&<p role="alert" className="fd-inline-error">{branchError}</p>}
      {error&&<div role="alert" className="fd-real-feedback is-error">{error}<button type="button" className="fd-secondary" onClick={refresh}>Atualizar</button></div>}
      {notice&&<p role="status" className="fd-real-feedback">{notice}</p>}
      <div className="fd-reservation-toolbar">
        <label>A partir de<input type="date" value={from} disabled={!!busy} onChange={event=>setFrom(event.target.value)}/></label>
        <label>Intervalo<select value={days} disabled={!!busy} onChange={event=>setDays(Number(event.target.value))}>
          <option value={7}>7 dias</option><option value={14}>14 dias</option><option value={31}>31 dias</option>
        </select></label>
        <button type="button" className="fd-secondary" onClick={refresh} disabled={loading||!!busy}>
          <ArrowClockwise size={17}/> Atualizar</button>
        <button type="button" className="fd-primary" disabled={!branchId||loading||!!busy||!tables.length}
          onClick={()=>{setCreateVisible(x=>!x);setError('');}} aria-expanded={createVisible}>
          <Plus size={17}/> Nova reserva</button>
      </div>
      {createVisible&&<form className="fd-reservation-form" onSubmit={event=>void create(event)}>
        <h3>Cadastrar reserva</h3>
        <div className="fd-reservation-grid">
          <label>Mesa<select required value={form.tableId} disabled={!!busy}
            onChange={event=>updateForm('tableId',event.target.value)}>
            <option value="">Selecione</option>
            {tables.map(table=><option value={table.id} key={table.id}>{table.name}{table.capacity!==null?' · até '+table.capacity+' pessoas':''}</option>)}
          </select></label>
          <label>Quantidade de pessoas<input required type="number" min={1} max={30} value={form.partySize}
            disabled={!!busy} onChange={event=>updateForm('partySize',Number(event.target.value))}/></label>
          <label>Nome do cliente<input required maxLength={100} value={form.customerName}
            disabled={!!busy} onChange={event=>updateForm('customerName',event.target.value)}/></label>
          <label>Telefone (opcional)<input inputMode="tel" maxLength={20} value={form.phone}
            disabled={!!busy} onChange={event=>updateForm('phone',event.target.value)}/></label>
          <label>Início<input required type="datetime-local" value={form.startsAt} disabled={!!busy}
            onChange={event=>updateForm('startsAt',event.target.value)}/></label>
          <label>Fim<input required type="datetime-local" value={form.endsAt} disabled={!!busy}
            onChange={event=>updateForm('endsAt',event.target.value)}/></label>
        </div>
        <label>Observações<input value={form.notes} maxLength={240} disabled={!!busy}
          onChange={event=>updateForm('notes',event.target.value)}/></label>
        <div className="fd-reservation-actions"><button type="submit" className="fd-primary"
          disabled={!canCreate||!!busy}>{busy?'Salvando…':'Confirmar reserva'}</button>
          <button type="button" className="fd-secondary" disabled={!!busy}
            onClick={()=>{setCreateVisible(false);setForm(emptyForm);createKey.current=null;}}>Cancelar</button>
        </div>
      </form>}
      {loading?<p role="status">Carregando agenda…</p>:<>
        <div className="fd-reservation-summary"><CalendarCheck size={18}/><strong>{active.length} {active.length===1?'reserva ativa':'reservas ativas'}</strong><span>{inactive.length} encerradas no intervalo</span></div>
        {hasMore&&<p role="alert" className="fd-inline-error">Mais de 200 reservas neste intervalo. Reduza o período para carregar todas.</p>}
        {list.length===0?<p className="fd-inline-empty">Nenhuma reserva neste intervalo.</p>:
        <ul className="fd-reservation-list">{list.map(item=><li className="fd-reservation-entry" key={item.id}>
          <div className="fd-reservation-header">
            <div><strong>{item.customerName}</strong><small>{item.tableName} · {item.partySize} pessoa(s)</small>
              <small>{shownTime(item.startsAt,zone)} até {shownTime(item.endsAt,zone)}</small></div>
            <span className={'fd-reservation-status is-'+item.status}>{stateText[item.status]}</span>
          </div>
          {item.notes&&<p className="fd-demo-note">{item.notes}</p>}
          {item.phone&&<small className="fd-reservation-phone">Telefone: {item.phone}</small>}
          {item.status==='booked'&&<>
            {editing===item.id?<form onSubmit={event=>void reschedule(item,event)} className="fd-reservation-form">
              <div className="fd-reservation-grid">
                <label>Mesa<select value={changeTable} disabled={!!busy} onChange={event=>setChangeTable(event.target.value)}>
                  {tables.map(table=><option key={table.id} value={table.id}>{table.name}</option>)}
                </select></label>
                <label>Início<input type="datetime-local" required disabled={!!busy}
                  value={changeStart} onChange={event=>setChangeStart(event.target.value)}/></label>
                <label>Fim<input type="datetime-local" required disabled={!!busy}
                  value={changeEnd} onChange={event=>setChangeEnd(event.target.value)}/></label>
              </div>
              <div className="fd-reservation-actions">
                <button className="fd-primary" disabled={!!busy} type="submit">Salvar remarcação</button>
                <button className="fd-secondary" disabled={!!busy} type="button" onClick={()=>setEditing(null)}>Voltar</button>
              </div>
            </form>:<div className="fd-reservation-actions">
              <button type="button" className="fd-secondary" disabled={!!busy} onClick={()=>startEdit(item)}>Remarcar</button>
              <button type="button" className="fd-secondary" disabled={!!busy} onClick={()=>setConfirm(item.id+':completed')}>Marcar atendida</button>
              <button type="button" className="fd-secondary" disabled={!!busy} onClick={()=>setConfirm(item.id+':cancelled')}>Cancelar reserva</button>
            </div>}
            {confirm.startsWith(item.id+':')&&<div role="alertdialog" aria-label="Confirmar atualização de reserva" className="fd-reservation-confirm">
              <p>Confirmar {confirm.endsWith(':cancelled')?'cancelamento':'conclusão'} de {item.customerName}?</p>
              <button type="button" className="fd-primary" disabled={!!busy}
                onClick={()=>void transition(item,confirm.endsWith(':cancelled')?'cancelled':'completed')}>Confirmar</button>
              <button type="button" className="fd-secondary" disabled={!!busy} onClick={()=>setConfirm('')}>Voltar</button>
            </div>}
          </>}
        </li>)}</ul>}
      </>}
    </section>
  </>;
}
