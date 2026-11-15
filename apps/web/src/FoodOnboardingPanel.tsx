import { Button } from "@/components/ui/button";
import {useEffect,useState} from 'react';
import {CheckCircle,Lightning} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import {getFoodTables} from './food-tables-api.mjs';
import {getFoodProducts} from './food-products-api.mjs';
type State={tables:number;products:number};
export function FoodOnboardingPanel({company,branchId}:{company:FoodCompany;branchId:string}){
 const [snapshot,setSnapshot]=useState<State|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!branchId)return;
  const controller=new AbortController();setSnapshot(null);setError('');
  void Promise.all([getFoodTables(fetch,company,branchId,controller.signal),getFoodProducts(fetch,company,branchId,controller.signal)])
   .then(([tables,menu])=>{if(!controller.signal.aborted)setSnapshot({tables:tables.tables.length,products:menu.products.length});})
   .catch(()=>{if(!controller.signal.aborted)setError('Não foi possível carregar as etapas iniciais.');});
  return()=>controller.abort();
 },[company.tenantId,company.id,branchId,revision]);
 async function initialize(){
  if(busy||!snapshot||snapshot.tables!==0)return;
  setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch('/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
     '/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branchId)+'/food/onboarding/tables',
     {method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:'{}'});
   const data=await response.json();
   if(!response.ok||!Number.isInteger(data.created))throw Error('failed');
   setNotice(data.alreadyConfigured?'A unidade já tinha mesas. Nenhuma foi modificada.':'Seis mesas criadas no Salão com capacidade para quatro pessoas.');
   setRevision(x=>x+1);
  }catch{setError('Não foi possível confirmar a preparação. Consulte as mesas antes de repetir.');}
  finally{setBusy(false);}
 }
 return <section className="fd-panel" aria-label="Configuração inicial da empresa" style={{display:'grid',gap:12}}>
  <div className="fd-panel-heading"><h2><Lightning size={19}/> Preparação da unidade</h2></div>
  <p>Após a ativação pelo Superadmin, conclua o básico. Nenhum pedido ou produto fictício será criado.</p>
  {snapshot&&<ul className="fd-inset-list">
    <li className="fd-inset-row"><div className="fd-inset-main"><strong><CheckCircle size={16}/> Unidade ativada</strong><small>Filial vinculada e autorizada</small></div></li>
    <li className="fd-inset-row"><div className="fd-inset-main"><strong>{snapshot.tables>0?'✓ ':''}Mesas cadastradas</strong><small>{snapshot.tables} mesas nesta unidade</small></div></li>
    <li className="fd-inset-row"><div className="fd-inset-main"><strong>{snapshot.products>0?'✓ ':''}Cardápio de produtos</strong><small>{snapshot.products} produtos cadastrados. Cadastre apenas preços reais.</small></div></li>
  </ul>}
  {snapshot?.tables===0&&<Button type="button" className="fd-primary" disabled={busy} onClick={()=>void initialize()} variant="ghost">{busy?'Preparando…':'Preparar 6 mesas iniciais'}</Button>}
  <p className="fd-demo-note">Equipe, permissões e cardápio digital são opcionais e exigem configuração explícita. Nenhuma ativação ou aprovação é automática.</p>
  {error&&<p role="alert" className="fd-inline-error">{error}</p>}
  {notice&&<p role="status" className="fd-real-feedback">{notice}</p>}
 </section>;
}
