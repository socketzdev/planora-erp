import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {useEffect,useMemo,useRef,useState} from 'react';
import {QrCode,Link as LinkIcon,ArrowClockwise,Printer,X} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import {readPublicMenuConfig,updatePublicMenuConfig,publicMenuHref,type PublicMenuConfig} from './food-public-menu-api.mjs';
import {createMenuPrintMatrix,localMenuPrintWarning,menuPrintCopies,type MenuPrintLayout,type MenuPrintMatrix} from './food-menu-print.mjs';
import './styles/food/public-menu.css';

function MenuQr({matrix,label}:{matrix:MenuPrintMatrix;label:string}){
 return <svg className="fd-qr-vector" viewBox={`0 0 ${matrix.size} ${matrix.size}`}
  role="img" aria-label={label} shapeRendering="crispEdges" xmlns="http://www.w3.org/2000/svg">
  <rect width={matrix.size} height={matrix.size} fill="#fff"/>
  <path fill="#101e14" d={matrix.path}/>
 </svg>;
}

export function FoodOptionalMenuPanel({company,branchId,branchName}:{company:FoodCompany;branchId:string;branchName:string}){
 const [config,setConfig]=useState<PublicMenuConfig|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const [printOpen,setPrintOpen]=useState(false);
 const [printLayout,setPrintLayout]=useState<MenuPrintLayout>('cards');
 const printDialog=useRef<HTMLDivElement>(null);
 const printButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const controller=new AbortController();setConfig(null);setPrintOpen(false);setLoading(true);setError('');
  void readPublicMenuConfig(fetch,company,branchId,controller.signal).then(v=>{
   if(!controller.signal.aborted){setConfig(v);setLoading(false);}
  }).catch(()=>{if(!controller.signal.aborted){setLoading(false);setError('Não foi possível consultar a publicação do cardápio.');}});
  return()=>controller.abort();
 },[company.tenantId,company.id,branchId]);
 async function save(action:'enable'|'disable'|'rotate'){
  if(!branchId||busy)return;
  if(action==='rotate'&&!window.confirm('Gerar outro QR? O link anterior deixará de funcionar imediatamente.'))return;
  setBusy(true);setError('');setNotice('');setPrintOpen(false);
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
  try{return createMenuPrintMatrix(href);}catch{return null;}
 },[href]);
 const printWarning=useMemo(()=>href?localMenuPrintWarning(href):null,[href]);
 useEffect(()=>{
  if(!printOpen)return;
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const overflow=document.body.style.overflow;
  document.body.classList.add('fd-qr-printing');
  document.body.style.overflow='hidden';
  printButton.current?.focus();
  const keydown=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();setPrintOpen(false);return;}
   if(event.key!=='Tab')return;
   const controls=Array.from(printDialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),a[href]')??[])
    .filter(el=>el.getClientRects().length>0);
   if(!controls.length)return;
   if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}
   else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}
  };
  document.addEventListener('keydown',keydown);
  return()=>{
   document.body.classList.remove('fd-qr-printing');
   document.body.style.overflow=overflow;
   document.removeEventListener('keydown',keydown);
   previous?.focus();
  };
 },[printOpen]);
 const copies=menuPrintCopies(printLayout);
 return <section className="fd-panel fd-public-menu-admin" aria-label="Cardápio digital opcional">
  <div className="fd-panel-heading"><h2><QrCode size={19}/> Cardápio digital por QR</h2><Badge className="fd-static-chip" variant="outline">{config?.enabled?'Publicado':'Opcional'}</Badge></div>
  <p>O cliente vê produtos e preços pelo celular, sem login. Não pode fazer pedidos nem acessar dados internos.</p>
  {loading&&<p role="status">Consultando publicação…</p>}
  {error&&<p role="alert" className="fd-inline-error">{error}</p>}
  {notice&&<p role="status" className="fd-real-feedback">{notice}</p>}
  {config&&!config.enabled&&<Button type="button" className="fd-primary" disabled={busy} onClick={()=>void save('enable')} variant="ghost">Ativar cardápio digital</Button>}
  {config?.enabled&&href&&<div className="fd-public-menu-share">
   {qr&&<div className="fd-qr-screen-preview"><MenuQr matrix={qr} label="QR Code do cardápio público desta unidade"/></div>}
   <div><strong>Link público da unidade</strong><p>Imprima uma placa A4 ou quatro cartões para colocar nas mesas. Apenas o QR e as instruções aparecem no papel.</p>
    <a href={href} target="_blank" rel="noopener noreferrer"><LinkIcon size={16}/> Abrir cardápio</a>
    <div className="fd-public-menu-actions">
     {qr&&<Button type="button" className="fd-primary" disabled={busy} onClick={()=>setPrintOpen(true)} variant="ghost"><Printer size={17}/> Imprimir QR Code</Button>}
     <Button type="button" className="fd-secondary" onClick={()=>void navigator.clipboard.writeText(href).then(()=>setNotice('Link copiado.')).catch(()=>setError('Copie o endereço diretamente do link.'))} variant="ghost">Copiar link</Button>
     <Button type="button" className="fd-secondary" disabled={busy} onClick={()=>void save('rotate')} variant="ghost"><ArrowClockwise size={16}/> Trocar QR</Button>
     <Button type="button" className="fd-secondary" disabled={busy} onClick={()=>void save('disable')} variant="ghost">Desativar</Button>
    </div>
    {printWarning&&<small role="note" className="fd-qr-print-warning">{printWarning}</small>}
    <small>O QR continua opcional. Trocar ou desativar o link invalida os códigos impressos anteriormente.</small>
   </div>
  </div>}
  {printOpen&&href&&qr&&<div className="fd-qr-print-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setPrintOpen(false);}}>
   <div className="fd-qr-print-dialog" ref={printDialog} role="dialog" aria-modal="true" aria-labelledby="fd-qr-print-title">
    <div className="fd-qr-print-toolbar">
     <div><h2 id="fd-qr-print-title">Imprimir QR do cardápio</h2><p>Pré-visualização pronta para impressão.</p></div>
     <Label>Formato
      <NativeSelect value={printLayout} onChange={event=>setPrintLayout(event.target.value as MenuPrintLayout)}>
       <option value="cards">4 cartões para mesas</option>
       <option value="poster">Placa A4</option>
      </NativeSelect>
     </Label>
     <div className="fd-qr-print-toolbar-actions">
      <Button type="button" className="fd-primary" ref={printButton} onClick={()=>window.print()} variant="ghost"><Printer size={17}/> Imprimir</Button>
      <Button type="button" className="fd-secondary" onClick={()=>setPrintOpen(false)} aria-label="Fechar visualização de impressão" variant="ghost"><X size={18}/></Button>
     </div>
    </div>
    {printWarning&&<p role="note" className="fd-qr-print-preview-warning">{printWarning}</p>}
    <div className={`fd-qr-print-sheet fd-qr-print-sheet--${printLayout}`} data-layout={printLayout} aria-label="Conteúdo que será impresso">
     {Array.from({length:copies},(_,index)=><article key={index} className="fd-qr-print-card">
      <span className="fd-qr-print-brand">✳ planora <span>food</span></span>
      <p className="fd-qr-print-kicker">CARDÁPIO DIGITAL</p>
      <h3>{company.name}</h3>
      <p className="fd-qr-print-branch">{branchName}</p>
      <MenuQr matrix={qr} label="QR Code para abrir o cardápio"/>
      <strong>Aponte a câmera e confira nosso cardápio</strong>
      <p className="fd-qr-print-url">{href}</p>
      <small>Consulta de produtos e preços. Faça seu pedido com a equipe.</small>
     </article>)}
    </div>
   </div>
  </div>}
 </section>;
}
