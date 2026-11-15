import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {BookOpen,Plus,Trash} from '@phosphor-icons/react';
import type {FoodCompany} from './food-company-access.mjs';
import type {FoodStockItem} from './food-stock-api.mjs';
import {parseStockQuantity} from './food-stock-api.mjs';
import {getFoodProducts,type FoodProduct} from './food-products-api.mjs';
import {getFoodRecipe,replaceFoodRecipe,type RecipeItem} from './food-recipes-api.mjs';
import './styles/food/recipes.css';

type Draft={stockItemId:string;quantity:string};
export function FoodRecipesPanel({company,branchId,stockItems,canManage}:{
  company:FoodCompany;branchId:string;stockItems:FoodStockItem[];canManage:boolean
}){
  const [products,setProducts]=useState<FoodProduct[]>([]);
  const [productId,setProductId]=useState('');
  const [original,setOriginal]=useState<RecipeItem[]>([]);
  const [draft,setDraft]=useState<Draft[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [emptyConfirmation,setEmptyConfirmation]=useState(false);
  const [problem,setProblem]=useState('');
  const [notice,setNotice]=useState('');
  const activeProduct=useRef('');
  activeProduct.current=productId;
  useEffect(()=>{
    if(!branchId||!canManage)return;
    const controller=new AbortController();setLoading(true);
    getFoodProducts(fetch,company,branchId,controller.signal).then(response=>{
      if(controller.signal.aborted)return;
      setProducts(response.products);
      setProductId(previous=>response.products.some(p=>p.id===previous)?previous:response.products[0]?.id??'');
    }).catch(()=>{if(!controller.signal.aborted)setProblem('Não foi possível carregar os produtos para vincular ingredientes.');})
    .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[company,branchId,canManage]);
  useEffect(()=>{
    if(!productId||!branchId||!canManage)return;
    const controller=new AbortController();
    setLoading(true);setProblem('');setNotice('');setEmptyConfirmation(false);setDraft([]);
    getFoodRecipe(fetch,company,branchId,productId,controller.signal).then(data=>{
      if(controller.signal.aborted||activeProduct.current!==productId)return;
      setOriginal(data.items);
      setDraft(data.items.map(item=>({stockItemId:item.stockItemId,quantity:item.quantityPerProduct.toString().replace('.',',')})));
      setLoading(false);
    }).catch(()=>{
      if(controller.signal.aborted||activeProduct.current!==productId)return;
      setOriginal([]);setDraft([]);setLoading(false);
      setProblem('Não foi possível carregar a ficha técnica deste produto.');
    });
    return()=>controller.abort();
  },[productId,branchId,company,canManage]);
  if(!canManage)return null;
  const names=new Map(stockItems.map(item=>[item.id,item]));
  function change(index:number,field:keyof Draft,value:string){
    setDraft(before=>before.map((item,i)=>i===index?{...item,[field]:value}:item));
    setEmptyConfirmation(false);setNotice('');
  }
  const ids=new Set(draft.map(item=>item.stockItemId));
  const valid=!!productId&&draft.length<=30&&ids.size===draft.length
    &&draft.every(item=>names.has(item.stockItemId)
      &&parseStockQuantity(item.quantity)!==null
      &&(parseStockQuantity(item.quantity)??0)>0
      &&(parseStockQuantity(item.quantity)??0)<=100000);
  async function save(event:FormEvent){
    event.preventDefault();
    if(!canManage||!valid||busy||loading||(draft.length===0&&original.length>0&&!emptyConfirmation))return;
    setBusy(true);setProblem('');setNotice('');
    try{
      const items=draft.map(item=>({stockItemId:item.stockItemId,
        quantityPerProduct:parseStockQuantity(item.quantity)!}));
      const result=await replaceFoodRecipe(fetch,company,branchId,productId,items);
      if(activeProduct.current!==productId)return;
      setOriginal(result.items);setDraft(result.items.map(item=>({
        stockItemId:item.stockItemId,quantity:item.quantityPerProduct.toString().replace('.',',')
      })));
      setEmptyConfirmation(false);
      setNotice(result.replayed?'Ficha técnica já estava atualizada.':'Ficha técnica salva. Próximos pedidos usarão esta composição.');
    }catch{
      if(activeProduct.current===productId)setProblem('Não foi possível salvar a ficha. Confira permissões e se os ingredientes ainda existem.');
    }finally{setBusy(false);}
  }
  return <section className="fd-panel fd-recipes-panel">
    <div className="fd-panel-heading"><h2><BookOpen size={19}/> Fichas técnicas</h2></div>
    <p className="fd-demo-note">Defina a quantidade de cada insumo consumida por uma unidade do produto. Baixa automática ao enviar a comanda, vender no balcão ou cadastrar entrega. Sem ficha cadastrada, não há baixa. Cancelamentos já enviados exigem ajuste manual de perda/devolução.</p>
    {products.length===0&&!loading?<p className="fd-inline-empty">Cadastre produtos no Cardápio para montar fichas.</p>:null}
    {products.length>0&&<form onSubmit={event=>void save(event)}>
      <Label className="fd-recipe-choice">Produto
        <NativeSelect value={productId} disabled={loading||busy} onChange={event=>setProductId(event.target.value)}>
          {products.map(product=><option value={product.id} key={product.id}>{product.name}</option>)}
        </NativeSelect>
      </Label>
      {loading?<p role="status">Carregando ingredientes…</p>:<>
        <div className="fd-recipe-list">
          {draft.map((entry,index)=><div key={index} className="fd-recipe-line">
            <Label>Insumo
              <NativeSelect disabled={busy} value={entry.stockItemId}
                onChange={event=>change(index,'stockItemId',event.target.value)}>
                {stockItems.map(item=><option key={item.id} value={item.id}
                  disabled={draft.some((row,i)=>i!==index&&row.stockItemId===item.id)}>
                  {item.name} ({item.unit})
                </option>)}
              </NativeSelect>
            </Label>
            <Label>Por produto ({names.get(entry.stockItemId)?.unit??'un'})
              <Input value={entry.quantity} inputMode="decimal" required
                onChange={event=>change(index,'quantity',event.target.value)}
                placeholder="Ex.: 0,125" disabled={busy}/>
            </Label>
            <Button type="button" className="fd-secondary" aria-label="Retirar ingrediente"
              disabled={busy} onClick={()=>{setDraft(before=>before.filter((_,i)=>i!==index));setEmptyConfirmation(false);}} variant="ghost">
              <Trash size={16}/>
            </Button>
          </div>)}
        </div>
        {draft.length===0&&<p className="fd-inline-empty">Nenhum insumo vinculado. Este produto não reduz estoque automaticamente.</p>}
        {stockItems.length>0&&draft.length<Math.min(30,stockItems.length)&&
          <Button className="fd-secondary" type="button" disabled={busy} onClick={()=>{
            const next=stockItems.find(item=>!ids.has(item.id));if(next)setDraft(rows=>[...rows,{stockItemId:next.id,quantity:'1'}]);
            setEmptyConfirmation(false);
          }} variant="ghost"><Plus size={17}/> Adicionar ingrediente</Button>}
        {draft.length===0&&original.length>0&&!emptyConfirmation&&
          <Button type="button" className="fd-secondary" disabled={busy} onClick={()=>setEmptyConfirmation(true)} variant="ghost">
            Confirmar remoção de toda a ficha
          </Button>}
        <div className="fd-recipe-actions">
          <Button type="submit" className="fd-primary" disabled={busy||!valid||loading||
            (draft.length===0&&original.length>0&&!emptyConfirmation)} variant="ghost">
            {busy?'Salvando…':'Salvar ficha técnica'}
          </Button>
        </div>
      </>}
    </form>}
    {problem&&<p role="alert" className="fd-inline-error">{problem}</p>}
    {notice&&<p role="status" className="fd-real-feedback">{notice}</p>}
  </section>;
}
