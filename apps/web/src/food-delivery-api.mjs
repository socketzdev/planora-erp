export class FoodDeliveryError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Não foi possível consultar as entregas.');this.status=status;this.code=code;}
}
const base=(company,branchId)=>'/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
  '/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branchId)+'/food/deliveries';
const states=new Set(['received','preparing','ready','out_for_delivery','delivered','cancelled']);
const methods=new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
const goodText=(value,min,max)=>typeof value==='string'&&value.trim().length>=min&&value.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
export function validateDeliveryInput(input){
  if(!input||typeof input!=='object')return null;
  const customerName=typeof input.customerName==='string'?input.customerName.trim():'';
  const phone=typeof input.phone==='string'?input.phone.replace(/\D/g,''):'';
  const address=typeof input.address==='string'?input.address.trim():'';
  const notes=typeof input.notes==='string'?input.notes.trim():'';
  if(!goodText(customerName,1,100)||!/^\d{8,13}$/.test(phone)
    ||!goodText(address,5,240)||!goodText(notes,0,300)
    ||!Array.isArray(input.items)||input.items.length<1||input.items.length>50)return null;
  const seen=new Set(),items=[];
  for(const item of input.items){
    if(!item||typeof item!=='object'||Object.keys(item).length!==2
      ||typeof item.productId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.productId)
      ||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>99
      ||seen.has(item.productId))return null;
    seen.add(item.productId);items.push({productId:item.productId,quantity:item.quantity});
  }
  return {customerName,phone,address,notes,items};
}
const validOrder=order=>order&&typeof order.id==='string'&&order.id.length>0
  &&states.has(order.state)&&typeof order.customerName==='string'&&typeof order.phone==='string'
  &&typeof order.address==='string'&&typeof order.notes==='string'
  &&Number.isSafeInteger(order.totalCents)&&order.totalCents>0
  &&typeof order.createdAt==='string'&&typeof order.updatedAt==='string'
  &&(order.paidAt===null||typeof order.paidAt==='string')
  &&(order.paidMethod===null||methods.has(order.paidMethod))
  &&((order.paidAt===null)===(order.paidMethod===null))
  &&Array.isArray(order.items)&&order.items.length>=1
  &&order.items.every(item=>item&&typeof item.productId==='string'&&typeof item.name==='string'
    &&Number.isSafeInteger(item.unitPriceCents)&&item.unitPriceCents>0
    &&Number.isInteger(item.quantity)&&item.quantity>0);
async function json(response){
  let data;try{data=await response.json();}catch{throw new FoodDeliveryError(response.status);}
  if(!response.ok)throw new FoodDeliveryError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  return data;
}
export async function getFoodDeliveries(fetcher,company,branchId,signal){
  const data=await json(await fetcher(base(company,branchId),{credentials:'include',cache:'no-store',signal}));
  if(!data||!Array.isArray(data.orders)||data.orders.length>50
    ||typeof data.canManage!=='boolean'||!data.orders.every(validOrder))
    throw new FoodDeliveryError(503,'INVALID_RESPONSE');
  return data;
}
export async function createFoodDelivery(fetcher,company,branchId,input,key){
  const payload=validateDeliveryInput(input);
  if(!payload||typeof key!=='string'||!key)throw new FoodDeliveryError(400,'INVALID_DELIVERY');
  const data=await json(await fetcher(base(company,branchId),{
    method:'POST',credentials:'include',cache:'no-store',headers:{
      'content-type':'application/json','idempotency-key':key
    },body:JSON.stringify(payload)
  }));
  if(!data||typeof data.id!=='string'||data.id.length===0
    ||!Number.isSafeInteger(data.totalCents)||data.totalCents<=0||typeof data.replayed!=='boolean')
    throw new FoodDeliveryError(503,'INVALID_RESPONSE');
  return data;
}
export async function advanceFoodDelivery(fetcher,company,branchId,orderId,state){
  if(!['preparing','ready','out_for_delivery','delivered','cancelled'].includes(state))
    throw new FoodDeliveryError(400,'INVALID_STATE');
  const data=await json(await fetcher(base(company,branchId)+'/'+encodeURIComponent(orderId)+'/transition',{
    method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},
    body:JSON.stringify({state})
  }));
  if(!data||data.state!==state||typeof data.replayed!=='boolean')
    throw new FoodDeliveryError(503,'INVALID_RESPONSE');
  return data;
}
export async function receiveFoodDelivery(fetcher,company,branchId,orderId,method){
  if(!methods.has(method))throw new FoodDeliveryError(400,'INVALID_METHOD');
  const data=await json(await fetcher(base(company,branchId)+'/'+encodeURIComponent(orderId)+'/receive',{
    method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},
    body:JSON.stringify({method})
  }));
  if(!data||data.method!==method||!Number.isSafeInteger(data.amountCents)
    ||data.amountCents<=0||typeof data.replayed!=='boolean')
    throw new FoodDeliveryError(503,'INVALID_RESPONSE');
  return data;
}
