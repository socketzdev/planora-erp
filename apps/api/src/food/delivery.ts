import type {ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import type {Service,SessionRequest} from './session-shared';
import {ids,readJson,onlyKeys,mapWrite,sqlError} from './session-shared';

type DeliveryRequest=SessionRequest & {params:SessionRequest['params'] & {orderId:string}};
type Item={productId:string;quantity:number};
const methods=new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
const states=new Set(['preparing','ready','out_for_delivery','delivered','cancelled']);
function detail(req:DeliveryRequest){
  const scope=ids(req.params),orderId=req.params.orderId.toLowerCase();
  return scope&&uuid.test(orderId)?{...scope,orderId}:null;
}
function deliveryInput(body:Record<string,unknown>){
  if(!onlyKeys(body,['customerName','phone','address','notes','items'])
    ||Object.keys(body).length!==5
    ||typeof body.customerName!=='string'||typeof body.phone!=='string'
    ||typeof body.address!=='string'||typeof body.notes!=='string'
    ||!Array.isArray(body.items)||body.items.length<1||body.items.length>50)return null;
  const customerName=body.customerName.trim(),phone=body.phone.replace(/\D/g,''),address=body.address.trim(),notes=body.notes.trim();
  if(!customerName||customerName.length>100||!/^\d{8,13}$/.test(phone)
    ||address.length<5||address.length>240||notes.length>300
    ||/[\u0000-\u001f\u007f]/.test(customerName+address+notes))return null;
  const items:Item[]=[],seen=new Set<string>();
  for(const value of body.items){
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const item=value as Record<string,unknown>;
    if(!onlyKeys(item,['productId','quantity'])||Object.keys(item).length!==2
      ||typeof item.productId!=='string'||!uuid.test(item.productId)
      ||typeof item.quantity!=='number'||!Number.isInteger(item.quantity)
      ||item.quantity<1||item.quantity>99)return null;
    const productId=item.productId.toLowerCase();
    if(seen.has(productId))return null;
    seen.add(productId);items.push({productId,quantity:item.quantity});
  }
  return {customerName,phone,address,notes,items};
}
export async function listDeliveries(req:SessionRequest,res:ServerResponse,service:Service):Promise<void>{
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled)return;
    if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
    const scope=ids(req.params);
    if(!scope)return respond(res,404,{code:'NOT_FOUND'});
    const q=new URL(req.url??'/','http://localhost').searchParams.get('limit');
    if(q!==null&&!/^(?:[1-9]|[1-9][0-9]|100)$/.test(q))return respond(res,400,{code:'INVALID_QUERY'});
    const limit=q===null?50:Number(q);
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'delivery'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      const rows=(await client.query("SELECT o.id,o.state,o.customer_name AS \"customerName\",o.phone,o.address,o.notes,\n o.total_cents::bigint AS \"totalCents\",o.created_at AS \"createdAt\",o.updated_at AS \"updatedAt\",\n o.paid_at AS \"paidAt\",o.paid_method AS \"paidMethod\",\n COALESCE((SELECT jsonb_agg(jsonb_build_object('productId',i.product_id,'name',i.name,\n   'unitPriceCents',i.unit_price_cents,'quantity',i.quantity) ORDER BY i.name)\n FROM public.food_delivery_item i WHERE i.tenant_id=o.tenant_id AND i.company_id=o.company_id\n AND i.branch_id=o.branch_id AND i.order_id=o.id),'[]'::jsonb) AS items\n FROM public.food_delivery_order o WHERE o.tenant_id=$1 AND o.company_id=$2 AND o.branch_id=$3\n ORDER BY o.created_at DESC,o.id DESC LIMIT $4",[scope.tenantId,scope.companyId,scope.branchId,limit])).rows;
      return {orders:rows.map(row=>({...row,totalCents:Number(row.totalCents)})),canManage:true};
    });
    return result?respond(res,200,result):respond(res,404,{code:'NOT_FOUND'});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function createDelivery(req:SessionRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params);
    if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const key=req.headers['idempotency-key'];
    if(typeof key!=='string'||!uuid.test(key)){req.resume();return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
    const body=await readJson(req,res);
    if(!body)return;
    const input=deliveryInput(body);
    if(!input)return respond(res,400,{code:'INVALID_DELIVERY'});
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'delivery'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      return (await client.query<{result:Record<string,unknown>}>(
        'SELECT public.food_delivery_create($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) AS result',
        [scope.tenantId,scope.companyId,scope.branchId,input.customerName,input.phone,input.address,
          input.notes,JSON.stringify(input.items),key.toLowerCase()])).rows[0]?.result??null;
    });
    const mapped=mapWrite(result);
    if(mapped)return respond(res,mapped.status,mapped.body);
    if(result?.error==='product_not_found')return respond(res,404,{code:'PRODUCT_NOT_FOUND'});
    if(result?.error==='invalid')return respond(res,400,{code:'INVALID_DELIVERY'});
    if(!result)return respond(res,404,{code:'NOT_FOUND'});
    if(typeof result.id!=='string'||!uuid.test(result.id)||typeof result.replayed!=='boolean')
      return respond(res,503,{code:'INVALID_RESPONSE'});
    return respond(res,result.replayed?200:201,{id:result.id,totalCents:Number(result.totalCents),replayed:result.replayed});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function transitionDelivery(req:DeliveryRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=detail(req);
    if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,['state'])||typeof body.state!=='string'||!states.has(body.state))
      return respond(res,400,{code:'INVALID_STATE'});
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'delivery'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      return (await client.query<{result:Record<string,unknown>}>(
        'SELECT public.food_delivery_transition($1,$2,$3,$4,$5) AS result',
        [scope.tenantId,scope.companyId,scope.branchId,scope.orderId,body.state])).rows[0]?.result??null;
    });
    const mapped=mapWrite(result);
    if(mapped)return respond(res,mapped.status,mapped.body);
    if(result?.error==='invalid_transition')return respond(res,409,{code:'INVALID_TRANSITION',state:result.state});
    if(result?.error==='invalid')return respond(res,400,{code:'INVALID_STATE'});
    if(!result)return respond(res,404,{code:'NOT_FOUND'});
    return respond(res,200,{state:result.state,replayed:result.replayed===true});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function receiveDelivery(req:DeliveryRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=detail(req);
    if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,['method'])||typeof body.method!=='string'||!methods.has(body.method))
      return respond(res,400,{code:'INVALID_METHOD'});
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'delivery'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      return (await client.query<{result:Record<string,unknown>}>(
        'SELECT public.food_delivery_receive($1,$2,$3,$4,$5) AS result',
        [scope.tenantId,scope.companyId,scope.branchId,scope.orderId,body.method])).rows[0]?.result??null;
    });
    const mapped=mapWrite(result);
    if(mapped)return respond(res,mapped.status,mapped.body);
    if(result?.error==='method_conflict')return respond(res,409,{code:'METHOD_CONFLICT'});
    if(result?.error==='not_delivered')return respond(res,409,{code:'NOT_DELIVERED',state:result.state});
    if(result?.error==='invalid')return respond(res,400,{code:'INVALID_METHOD'});
    if(!result)return respond(res,404,{code:'NOT_FOUND'});
    return respond(res,200,{amountCents:Number(result.amountCents),method:result.method,replayed:result.replayed===true});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
