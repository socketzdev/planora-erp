import {useEffect,useMemo,useState} from 'react';
import {QrCode,Link as LinkIcon,ArrowClockwise} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import {readPublicMenuConfig,updatePublicMenuConfig,publicMenuHref,type PublicMenuConfig} from './food-public-menu-api.mjs';
import qrcode from './vendor/qrcode-generator.mjs';
import './styles/food/public-menu.css';

export function FoodOptionalMenuPanel({company,branchId}:{company:FoodCompany;branchId:string}){
 const [config,setConfig]=useState<PublicMenuConfig|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  const controller=new AbortController();setConfig(null);setLoading(true);setError('');
  void readPublicMenuConfig(fetch,company,branchId,controller.signal).then(v=>{
   if(!controller.signal.aborted){setConfig(v);setLoading(false);}
  }).catch(()=>{if(!controller.signal.aborted){setLoading(false);setError('Não foi possível consultar a publicação do cardápio.');}});
  return()=>controller.abort();
 },[company.tenantId,company.id,branchId]);
 async function save(action:'enable'|'disable'|'rotate'){
  if(!branchId||busy)return;
  if(action==='rotate'&&!window.confirm('Gerar outro QR? O link anterior deixará de funcionar imediatamente.'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const response=await updatePublicMenuConfig(fetch,company,branchId,action);
   setConfig(response);
   setNotice(action==='disable'?'Cardápio público desativado.':action==='rotate'?'Novo link criado. O anterior foi revogado.':'Cardápio publicado somente para consulta.');
  }catch{setError('A alteração não foi confirmada. Atualize antes de tentar novamente.');}
  finally{setBusy(false);}
 }
 const href=config?.enabled&&config.publicId?publicMenuHref(window.location.origin,config.publicId):null;
 const qr=useMemo(()=>{
  if(!href)return null;
  try{const code=qrcode(0,'M');code.addData(href);code.make();return code.createDataURL(5,20);}
  catch{return null;}
 },[href]);
 return <section className="fd-panel fd-public-menu-admin" aria-label="Cardápio digital opcional">
  <div className="fd-panel-heading"><h2><QrCode size={19}/> Cardápio digital por QR</h2><span className="fd-static-chip">{config?.enabled?'Publicado':'Opcional'}</span></div>
  <p>O cliente vê produtos e preços pelo celular, sem login. Não pode fazer pedidos nem acessar dados internos.</p>
  {loading&&<p role="status">Consultando publicação…</p>}
  {error&&<p role="alert" className="fd-inline-error">{error}</p>}
  {notice&&<p role="status" className="fd-real-feedback">{notice}</p>}
  {config&&!config.enabled&&<button type="button" className="fd-primary" disabled={busy} onClick={()=>void save('enable')}>Ativar cardápio digital</button>}
  {config?.enabled&&href&&<div className="fd-public-menu-share">
   {qr&&<img src={qr} width={210} height={210} alt="QR Code do cardápio público desta unidade"/>}
   <div><strong>Link público da unidade</strong><p>Para imprimir o QR, abra o link em um aparelho ou imprima esta página.</p>
    <a href={href} target="_blank" rel="noopener noreferrer"><LinkIcon size={16}/> Abrir cardápio</a>
    <div className="fd-public-menu-actions">
     <button type="button" className="fd-secondary" onClick={()=>void navigator.clipboard.writeText(href).then(()=>setNotice('Link copiado.')).catch(()=>setError('Copie o endereço diretamente do link.'))}>Copiar link</button>
     <button type="button" className="fd-secondary" disabled={busy} onClick={()=>void save('rotate')}><ArrowClockwise size={16}/> Trocar QR</button>
     <button type="button" className="fd-secondary" disabled={busy} onClick={()=>void save('disable')}>Desativar</button>
    </div><small>Para leitura pelo celular, publique em um endereço HTTPS acessível na rede. localhost funciona apenas neste computador.</small>
   </div>
  </div>}
 </section>;
}
