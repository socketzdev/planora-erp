import { useEffect,useState,type FormEvent } from 'react';
import type { FoodCompany } from './food-company-access.mjs';
import { FoodCustomersError,getFoodCustomers,type FoodCustomer } from './food-customers-api.mjs';
import { FoodSessionError,linkFoodSessionCustomer } from './food-session-api.mjs';

export function FoodSessionCustomerPanel({company,branchId,tableId,sessionId,customerId,onLinked}:{
  company:FoodCompany;branchId:string;tableId:string;sessionId:string;customerId:string|null;
  onLinked:(customerId:string|null,customerName:string|null)=>void;
}) {
  const [customers,setCustomers]=useState<FoodCustomer[]>([]);
  const [choice,setChoice]=useState(customerId ?? '');
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  useEffect(()=>{setChoice(customerId??'');},[customerId]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);
    getFoodCustomers(fetch,company,branchId,controller.signal)
      .then(data=>{if (!controller.signal.aborted){setCustomers(data.customers);setLoading(false);}})
      .catch((reason)=>{
        if (controller.signal.aborted) return;
        setError(reason instanceof FoodCustomersError && reason.status===401
          ? 'Sua sessão expirou.' : 'Não foi possível carregar os clientes desta unidade.');
        setLoading(false);
      });
    return ()=>controller.abort();
  },[company,branchId,sessionId]);
  async function submit(event:FormEvent) {
    event.preventDefault();
    if (saving||loading) return;
    setSaving(true);setError('');setNotice('');
    try {
      const result=await linkFoodSessionCustomer(fetch,company,branchId,tableId,choice||null);
      onLinked(result.customerId,result.customerName);
      setNotice(result.changed ? 'Cliente da comanda atualizado.' : 'Esse cliente já está vinculado.');
    } catch(reason) {
      setError(reason instanceof FoodSessionError && reason.code==='CUSTOMER_NOT_FOUND'
        ? 'Cliente não encontrado nesta unidade. Atualize o cadastro.' : reason instanceof FoodSessionError && reason.status===403
          ? 'Você não tem permissão para alterar esta comanda.' : 'Não foi possível atualizar o cliente. Tente novamente.');
    } finally {setSaving(false);}
  }
  return <form className="fd-real-form fd-session-customer" onSubmit={event=>void submit(event)}>
    <h3>Vincular cliente à comanda</h3>
    <p className="fd-demo-note">Use um cliente já cadastrado nesta unidade. Você pode remover o vínculo sem apagar o cadastro.</p>
    <label>Cliente
      <select value={choice} disabled={loading||saving} onChange={event=>{setChoice(event.target.value);setNotice('');}}>
        <option value="">Nenhum cliente</option>
        {customers.map(customer=><option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</option>)}
      </select>
    </label>
    {error && <p role="alert" className="fd-inline-error">{error}</p>}
    {notice && <p role="status" className="fd-real-feedback">{notice}</p>}
    <div className="fd-real-form-actions"><button type="submit" className="fd-primary" disabled={saving||loading}>
      {saving?'Salvando…':loading?'Carregando clientes…':'Salvar vínculo'}
    </button></div>
  </form>;
}
