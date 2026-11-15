import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {useEffect,useState} from 'react';
import {Printer,ShieldCheck,ArrowClockwise} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
type DeviceStatus={enabled:boolean;deviceName:string|null;terminalId:string|null;updatedAt:string|null;token?:string};
const endpoint=(company:FoodCompany,branchId:string)=>'/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
 '/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branchId)+'/food/print-device';
async function request(url:string,body?:object,signal?:AbortSignal):Promise<DeviceStatus>{
 const response=await fetch(url,{method:body?'POST':'GET',credentials:'include',cache:'no-store',
  ...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{}),signal});
 const data=await response.json();
 if(!response.ok||typeof data?.enabled!=='boolean')throw Error('UNAVAILABLE');
 return data;
}
export function FoodPrintDevicePanel({company,branchId}:{company:FoodCompany;branchId:string}){
 const [status,setStatus]=useState<DeviceStatus|null>(null);
 const [visibleToken,setVisibleToken]=useState(''),[name,setName]=useState('Impressora da cozinha');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [pendingAction,setPendingAction]=useState<'enroll'|'disable'|null>(null);
 useEffect(()=>{
  const controller=new AbortController();setStatus(null);setVisibleToken('');setError('');
  void request(endpoint(company,branchId),undefined,controller.signal)
   .then(s=>{if(!controller.signal.aborted)setStatus(s);})
   .catch(()=>{if(!controller.signal.aborted)setError('Não foi possível consultar o dispositivo.');});
  return()=>controller.abort();
 },[company.tenantId,company.id,branchId]);
 async function update(action:'enroll'|'disable'){
  if(busy)return;
  setBusy(true);setError('');setNotice('');setVisibleToken('');
  try{
   const result=await request(endpoint(company,branchId),action==='enroll'?{action,name:name.trim()}:{action});
   setStatus(result);
   if(action==='enroll'){
    if(typeof result.token!=='string'||result.token.length!==64)throw Error('INVALID_TOKEN');
    setVisibleToken(result.token);
    setNotice('Dispositivo cadastrado. Guarde a chave agora: ela não será mostrada novamente.');
   }else setNotice('Dispositivo revogado. Ele não receberá novas comandas.');
  }catch{setError('Não foi possível confirmar o cadastro. Consulte o estado antes de repetir.');}
  finally{setBusy(false);}
 }
 return <section className="fd-panel" style={{display:'grid',gap:13}} aria-label="Impressora automática independente">
  <div className="fd-panel-heading"><h2><Printer size={19}/> Impressão automática sem navegador</h2></div>
  <p>O serviço local na máquina da cozinha busca comandas mesmo com o caixa fechado. Requer impressora ESC/POS TCP e um processo local ativo.</p>
  {status&&<p className="fd-demo-note"><ShieldCheck size={17}/> {status.enabled?'Dispositivo habilitado: '+(status.deviceName??'Impressora'):'Nenhum dispositivo ativo nesta unidade'}</p>}
  <Label>Nome do dispositivo<Input value={name} maxLength={60} autoComplete="off" disabled={busy} onChange={e=>setName(e.target.value)}/></Label>
  <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
   <Button type="button" className="fd-primary" disabled={busy||!name.trim()} onClick={()=>{if(status?.enabled)setPendingAction('enroll');else void update('enroll');}} variant="ghost">
    <ArrowClockwise size={16}/> {status?.enabled?'Substituir dispositivo':'Cadastrar dispositivo'}
   </Button>
   {status?.enabled&&<Button type="button" className="fd-secondary" disabled={busy} onClick={()=>setPendingAction('disable')} variant="ghost">Revogar acesso</Button>}
  </div>
  {visibleToken&&<div className="fd-real-feedback"><strong>Chave de configuração (exibição única)</strong>
   <p>Configure a variável <code>PLANORA_PRINT_DEVICE_TOKEN</code> no computador da impressora, sem compartilhar a chave com garçons.</p>
   <code style={{display:'block',overflowWrap:'anywhere',padding:10,background:'#f5f8f5',borderRadius:12}}>{visibleToken}</code>
   <Button type="button" className="fd-secondary" onClick={()=>void navigator.clipboard.writeText(visibleToken).then(()=>setNotice('Chave copiada.')).catch(()=>setError('Copie a chave manualmente.'))} variant="ghost">Copiar chave</Button>
  </div>}
  <p className="fd-demo-note">Inicie <code>node scripts/planora-headless-print.mjs</code> com as variáveis do guia <code>docs/runbooks/food-headless-print.md</code>. O status “enviado ao socket” NÃO significa impressão física.</p>
  {error&&<p role="alert" className="fd-inline-error">{error}</p>}
  {notice&&<p role="status" className="fd-real-feedback">{notice}</p>}
  <AlertDialog open={pendingAction!==null} onOpenChange={open=>{if(!open&&!busy)setPendingAction(null);}}>
   <AlertDialogContent container={document.querySelector<HTMLElement>('.fd-app')} className="fd-reservation-confirm"
     onEscapeKeyDown={event=>{if(busy)event.preventDefault();}}>
    <AlertDialogTitle>{pendingAction==='disable'?'Revogar impressão automática?':'Substituir dispositivo?'}</AlertDialogTitle>
    <AlertDialogDescription>{pendingAction==='disable'
      ?'O dispositivo perderá acesso às próximas comandas desta unidade.'
      :'A credencial do dispositivo anterior será revogada imediatamente. Atualize a configuração local para continuar imprimindo.'}</AlertDialogDescription>
    <div className="fd-flow-actions">
     <Button type="button" className="fd-secondary" disabled={busy} onClick={()=>setPendingAction(null)} variant="ghost">Voltar</Button>
     <Button type="button" className="fd-primary" disabled={busy} onClick={()=>{const action=pendingAction;setPendingAction(null);if(action)void update(action);}} variant="ghost">Confirmar alteração</Button>
    </div>
   </AlertDialogContent>
  </AlertDialog>
 </section>;
}
