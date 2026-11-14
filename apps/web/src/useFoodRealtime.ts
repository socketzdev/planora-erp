import {useEffect,useRef,useState} from 'react';
import type {FoodCompany} from './food-company-access.mjs';
import {foodEventUrl,foodReconnectDelay} from './food-events-api.mjs';

export type FoodLiveStatus='connecting'|'live'|'fallback'|'offline'|'unauthorized';

// Uma conexão por componente ativo, sem credencial em URL nem armazenamento.
export function useFoodRealtime(company:FoodCompany,branchId:string,onInvalidate:()=>void):FoodLiveStatus{
 const callback=useRef(onInvalidate);callback.current=onInvalidate;
 const [status,setStatus]=useState<FoodLiveStatus>('connecting');
 useEffect(()=>{
   if(!branchId){setStatus('fallback');return;}
   let closed=false,revoked=false,stream:EventSource|null=null,reconnect:ReturnType<typeof setTimeout>|undefined;
   let attempt=0,lastInvalidate=0;
   const scope=foodEventUrl(company,branchId);
   const refresh=()=>{
     if(closed||document.hidden||!navigator.onLine)return;
     const now=Date.now();
     // Evitar múltiplos GET de mesas se o backend emitiu vários eventos da mesma transação.
     if(now-lastInvalidate<450)return;
     lastInvalidate=now;callback.current();
   };
   function disconnect(){
     stream?.close();stream=null;
     if(reconnect){clearTimeout(reconnect);reconnect=undefined;}
   }
   function start(){
     if(closed)return;
     disconnect();
     if(!navigator.onLine||document.hidden){
       setStatus(navigator.onLine?'fallback':'offline');return;
     }
     if(typeof EventSource==='undefined'){setStatus('fallback');return;}
     setStatus('connecting');
     if(revoked)return;
     const es=new EventSource(scope,{withCredentials:true});
     stream=es;
     es.addEventListener('open',()=>{if(closed||stream!==es)return;
       attempt=0;setStatus('live');});
     es.addEventListener('ready',()=>{if(closed||stream!==es)return;refresh();});
     es.addEventListener('invalidate',()=>{if(closed||stream!==es)return;refresh();});
     es.addEventListener('revoked',()=>{if(closed||stream!==es)return;
       es.close();stream=null;revoked=true;setStatus('unauthorized');
       // Trigger a protected REST check to clear stale records immediately.
       callback.current();});
     es.addEventListener('interrupted',()=>{if(closed||stream!==es)return;
       es.close();stream=null;setStatus('fallback');
       const delay=foodReconnectDelay(attempt++,Math.random());
       reconnect=setTimeout(()=>{reconnect=undefined;start();},delay);
     });
     es.addEventListener('error',()=>{
       if(closed||stream!==es)return;
       es.close();stream=null;
       setStatus('fallback');
       // Evitar loop de reconexão simultâneo: apenas um timer com jitter.
       const delay=foodReconnectDelay(attempt++,Math.random());
       reconnect=setTimeout(()=>{reconnect=undefined;start();},delay);
     });
   }
   const focus=()=>{
     if(closed)return;
     if(revoked){if(document.hidden||!navigator.onLine)return;revoked=false;}
     if(!navigator.onLine||document.hidden){disconnect();setStatus(navigator.onLine?'fallback':'offline');return;}
     refresh();if(!stream&&!reconnect)start();
   };
   // Enquanto há SSE, não fazer polling. Fallback conservador para rede ruim.
   // Releitura de segurança também com SSE ativo: recupera perdas de eventos em redes móveis.
   const fallback=setInterval(()=>{if(!revoked&&(!stream||Date.now()-lastInvalidate>60000))refresh();},20000);
   document.addEventListener('visibilitychange',focus);
   window.addEventListener('online',focus);window.addEventListener('offline',focus);
   window.addEventListener('focus',focus);
   start();
   return()=>{
     closed=true;disconnect();if(fallback)clearInterval(fallback);
     document.removeEventListener('visibilitychange',focus);
     window.removeEventListener('online',focus);window.removeEventListener('offline',focus);
     window.removeEventListener('focus',focus);
   };
 },[company.tenantId,company.id,branchId]);
 return status;
}
