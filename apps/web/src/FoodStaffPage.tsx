import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {useEffect,useState,type FormEvent} from 'react';
import {CheckCircle,Clock,Plus,ShieldCheck,Trash,UsersThree} from '@phosphor-icons/react';
import {FoodHeading} from './FoodDashboardUI';
import {getFoodBranches,type FoodBranch} from './food-tables-api.mjs';
import {FoodStaffError,getFoodStaff,setFoodWaiter,type FoodWaiter} from './food-staff-api.mjs';
import type {CompanyPageProps} from './FoodPageShared';

export function FoodStaffPage({company}:CompanyPageProps){
  const [branches,setBranches]=useState<FoodBranch[]>([]);
  const [branchId,setBranchId]=useState('');
  const [waiters,setWaiters]=useState<FoodWaiter[]>([]);
  const [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const [email,setEmail]=useState('');
  const [confirmRemoval,setConfirmRemoval]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    getFoodBranches(fetch,company,controller.signal)
      .then(list=>{
        if(controller.signal.aborted)return;
        setBranches(list);
        setBranchId(id=>list.some(unit=>unit.id===id)?id:list[0]?.id??'');
        if(!list.length)setLoading(false);
      })
      .catch(()=>{
        if(!controller.signal.aborted){setError('Não foi possível consultar as unidades.');setLoading(false);}
      });
    return ()=>controller.abort();
  },[company.tenantId,company.id]);
  useEffect(()=>{
    if(!branchId){setWaiters([]);setTotal(0);return;}
    const controller=new AbortController();
    setLoading(true);setError('');setConfirmRemoval('');
    getFoodStaff(fetch,company,branchId,controller.signal)
      .then(result=>{
        if(controller.signal.aborted)return;
        setWaiters(result.waiters);setTotal(result.count);
      }).catch(reason=>{
        if(controller.signal.aborted)return;
        setWaiters([]);setTotal(0);
        setError(reason instanceof FoodStaffError&&reason.status===403
          ? 'Sua conta não tem permissão de gerenciamento nesta unidade.'
          : reason instanceof FoodStaffError&&reason.status===401
          ? 'Sua sessão expirou. Entre novamente.':'Falha ao consultar a equipe. Confira sua conexão.');
      }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[company.tenantId,company.id,branchId,revision]);
  async function changeWaiter(address:string,enabled:boolean){
    if(busy||!branchId)return;
    setBusy(true);setError('');setNotice('');
    try{
      const response=await setFoodWaiter(fetch,company,branchId,address,enabled);
      setConfirmRemoval('');
      if(enabled)setEmail('');
      setNotice(response.changed
        ? enabled?'Garçom associado à unidade. O acesso será reconhecido na próxima verificação da conta.':'Vínculo de garçom encerrado.'
        : enabled?'Este profissional já está associado à unidade.':'Este profissional já não possui essa atribuição.');
      setRevision(value=>value+1);
    }catch(reason){
      const code=reason instanceof FoodStaffError?reason.code:'';
      setError(code==='MEMBER_NOT_FOUND'
        ? 'Este e-mail precisa pertencer a um funcionário com vínculo ativo na empresa e nesta unidade.'
        : code==='FORBIDDEN'?'Sua conta não possui permissão para alterar esta equipe.'
        : code==='INVALID_STAFF'?'Confira o e-mail.':'Não foi possível confirmar a operação. Atualize a lista antes de tentar novamente.');
    }finally{setBusy(false);}
  }
  function submit(event:FormEvent){
    event.preventDefault();
    void changeWaiter(email,true);
  }
  return <>
    <FoodHeading title="Equipe de salão" description="Garçons autorizados a registrar e entregar comandas sem acessar o financeiro.">
      <Badge className="fd-static-chip" variant="outline"><ShieldCheck size={18}/> Perfis restritos</Badge>
    </FoodHeading>
    <div className="fd-staff-header fd-panel">
      <div className="fd-staff-intro">
        <span className="fd-staff-big-icon"><UsersThree size={26}/></span>
        <div><strong>Equipe operacional</strong><p>Garçons conseguem abrir mesas, registrar pedidos e imprimir comandas. Não finalizam pagamentos nem alteram o estoque.</p></div>
      </div>
      <Label className="fd-staff-branch">Unidade
        <NativeSelect value={branchId} onChange={event=>{setBranchId(event.target.value);setNotice('');setEmail('');}}
          disabled={busy||!branches.length}>
          {!branches.length&&<option value="">Sem unidade disponível</option>}
          {branches.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}
        </NativeSelect>
      </Label>
    </div>
    {notice&&<p className="fd-real-feedback" role="status"><CheckCircle size={18}/>{notice}</p>}
    {error&&<div className="fd-real-feedback is-error" role="alert">{error}
      <Button className="fd-secondary" type="button" onClick={()=>setRevision(value=>value+1)} variant="ghost">Atualizar</Button></div>}
    <div className="fd-staff-grid">
      <section className="fd-panel fd-staff-form-card">
        <div className="fd-staff-section-title"><span className="fd-metric-icon"><Plus size={22}/></span>
          <div><h2>Adicionar garçom</h2><p>O funcionário já deve ter conta e acesso autorizado à unidade.</p></div></div>
        <form onSubmit={submit} className="fd-staff-form">
          <Label>E-mail do funcionário<Input type="email" required maxLength={254} autoComplete="off"
            placeholder="garcom@restaurante.com.br" value={email} disabled={busy||!branchId}
            onChange={event=>setEmail(event.target.value)}/></Label>
          <Button className="fd-primary" type="submit" disabled={!branchId||!email.trim()||busy} variant="ghost">
            <Plus size={19}/>{busy?'Salvando…':'Autorizar garçom'}</Button>
        </form>
        <p className="fd-staff-hint"><ShieldCheck size={17}/> A autorização é conferida pelo banco e registrada em auditoria. Não cria conta nova nem permite elevar o usuário a gerente.</p>
      </section>
      <section className="fd-panel fd-staff-list-card">
        <div className="fd-staff-section-title"><span className="fd-metric-icon"><UsersThree size={22}/></span>
          <div><h2>Garçons da unidade</h2><p>{loading?'Consultando…':`${total} ${total===1?'profissional associado':'profissionais associados'}`}</p></div></div>
        {loading?<p className="fd-inline-empty" role="status">Carregando profissionais…</p>
          :!waiters.length?<p className="fd-inline-empty">Nenhum garçom associado a esta unidade.</p>
          :<ul className="fd-staff-list">{waiters.map(waiter=><li key={waiter.email}>
            <span className="fd-staff-avatar" aria-hidden="true">{Array.from(waiter.name)[0]?.toUpperCase()??'•'}</span>
            <div><strong>{waiter.name}</strong><small>{waiter.email}</small></div>
            {confirmRemoval===waiter.email?<div className="fd-staff-confirm">
              <Button className="fd-secondary" type="button" onClick={()=>setConfirmRemoval('')} disabled={busy} variant="ghost">Voltar</Button>
              <Button className="fd-staff-remove" type="button" onClick={()=>void changeWaiter(waiter.email,false)} disabled={busy} variant="ghost">Confirmar remoção</Button>
            </div>:<Button className="fd-staff-remove" type="button" aria-label={`Remover garçom ${waiter.name}`}
              onClick={()=>setConfirmRemoval(waiter.email)} disabled={busy} variant="ghost"><Trash size={18}/></Button>}
          </li>)}</ul>}
        {total>100&&<p className="fd-staff-hint"><Clock size={16}/> Há mais de 100 atribuições. A lista foi limitada; a paginação será necessária para visualizar todas.</p>}
      </section>
    </div>
    <p className="fd-staff-footnote">O acesso é por empresa e unidade. Alterações de perfil não interrompem uma impressão já iniciada nem comprovam que o papel foi emitido.</p>
  </>;
}
