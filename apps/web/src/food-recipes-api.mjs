export class FoodRecipeError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Não foi possível consultar a ficha técnica.');this.status=status;this.code=code;}
}
const recipeUrl=(company,branchId,productId)=>'/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
 '/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branchId)+
 '/food/products/'+encodeURIComponent(productId)+'/recipe';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validRecipeParts(items){
  if(!Array.isArray(items)||items.length>30)return false;
  const seen=new Set();
  return items.every(part=>{
    if(!part||typeof part!=='object'||Object.keys(part).length!==2
      ||typeof part.stockItemId!=='string'||!uuid.test(part.stockItemId)
      ||typeof part.quantityPerProduct!=='number'||!Number.isFinite(part.quantityPerProduct)
      ||part.quantityPerProduct<=0||part.quantityPerProduct>100000
      ||Math.abs(part.quantityPerProduct*1000-Math.round(part.quantityPerProduct*1000))>=1e-6
      ||seen.has(part.stockItemId.toLowerCase()))return false;
    seen.add(part.stockItemId.toLowerCase());return true;
  });
}
const validResult=(data,productId,save)=>!!data&&data.productId===productId
  &&Array.isArray(data.items)&&data.items.length<=30
  &&data.items.every(item=>item&&typeof item.stockItemId==='string'&&uuid.test(item.stockItemId)
    &&typeof item.name==='string'&&item.name.length>0
    &&['un','kg','g','l','ml'].includes(item.unit)
    &&typeof item.quantityPerProduct==='number'&&Number.isFinite(item.quantityPerProduct)
    &&item.quantityPerProduct>0&&item.quantityPerProduct<=100000)
  &&(save?typeof data.replayed==='boolean':data.canManage===true);
async function json(response){
  let data;try{data=await response.json();}catch{throw new FoodRecipeError(response.status);}
  if(!response.ok)throw new FoodRecipeError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  return data;
}
export async function getFoodRecipe(fetcher,company,branchId,productId,signal){
  const data=await json(await fetcher(recipeUrl(company,branchId,productId),{
    credentials:'include',cache:'no-store',signal
  }));
  if(!validResult(data,productId,false))throw new FoodRecipeError(503,'INVALID_RESPONSE');
  return data;
}
export async function replaceFoodRecipe(fetcher,company,branchId,productId,items){
  if(!uuid.test(productId)||!validRecipeParts(items))throw new FoodRecipeError(400,'INVALID_RECIPE');
  const data=await json(await fetcher(recipeUrl(company,branchId,productId),{
    method:'PUT',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},
    body:JSON.stringify({items})
  }));
  if(!validResult(data,productId,true))throw new FoodRecipeError(503,'INVALID_RESPONSE');
  return data;
}
