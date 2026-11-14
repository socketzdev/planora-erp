import {useEffect,useState} from 'react';
import {ForkKnife,ArrowLeft} from '@phosphor-icons/react';
import './styles/food/public-menu.css';

type Product={name:string;description:string;category:string;priceCents:number};
type Menu={companyName:string;branchName:string;orderingEnabled:false;products:Product[]};
function validMenu(v:unknown):v is Menu{
 if(!v||typeof v!=='object')return false;
 const m=v as Partial<Menu>;
 return typeof m.companyName==='string'&&typeof m.branchName==='string'
  &&m.orderingEnabled===false&&Array.isArray(m.products)&&m.products.length<=200
  &&m.products.every(x=>x&&typeof x.name==='string'&&typeof x.description==='string'
   &&typeof x.category==='string'&&Number.isSafeInteger(x.priceCents)&&x.priceCents>=1);
}
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
export default function PublicFoodMenu(){
 const id=window.location.pathname.split('/')[2]??'';
 const [menu,setMenu]=useState<Menu|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  if(!/^[0-9a-f-]{36}$/i.test(id)){setError(true);setLoading(false);return;}
  void fetch('/api/public/food-menu/'+encodeURIComponent(id),{cache:'no-store',signal:controller.signal})
   .then(async r=>{if(!r.ok)throw Error('unavailable');const data:unknown=await r.json();if(!validMenu(data))throw Error('invalid');return data;})
   .then(data=>{if(!controller.signal.aborted){setMenu(data);setLoading(false);}})
   .catch(()=>{if(!controller.signal.aborted){setError(true);setLoading(false);}});
  return()=>controller.abort();
 },[id]);
 const categories=menu?Array.from(new Set(menu.products.map(p=>p.category))):[];
 return <main className="fd-public-menu-page"><div className="fd-public-menu-wrap">
  <header className="fd-public-menu-hero"><span className="fd-public-menu-brand">✳ planora <span>food</span></span>
   {menu?<><p className="fd-public-menu-kicker">CARDÁPIO DIGITAL</p><h1>{menu.companyName}</h1><p>{menu.branchName} · Preços em reais</p></>:<h1>Cardápio digital</h1>}</header>
  {loading&&<section role="status" className="fd-public-menu-empty">Carregando cardápio…</section>}
  {error&&<section role="alert" className="fd-public-menu-empty"><h2>Cardápio indisponível</h2><p>Este QR pode ter sido desativado ou substituído pelo estabelecimento.</p></section>}
  {menu&&<>{menu.products.length===0?<section className="fd-public-menu-empty"><ForkKnife size={30}/><h2>Em preparação</h2><p>O estabelecimento ainda não publicou produtos nesta unidade.</p></section>
   :categories.map(cat=><section key={cat} className="fd-public-menu-category"><h2>{cat}</h2><div className="fd-public-menu-grid">{menu.products.filter(p=>p.category===cat).map((p,i)=><article key={cat+i}><h3>{p.name}</h3>{p.description&&<p>{p.description}</p>}<strong>{money(p.priceCents)}</strong></article>)}</div></section>)}
   <footer>Cardápio informativo. Para fazer um pedido, fale com a equipe do estabelecimento.</footer></>}
  <a className="fd-public-menu-back" href="/login"><ArrowLeft size={16}/> Planora</a>
 </div></main>;
}
