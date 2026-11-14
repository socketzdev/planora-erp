// Mutation IDs are persisted before sending bytes. No personally identifying data is stored.
const prefix='planora.food.pending-add.v1:';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const pendingFoodAddScope=(company,branchId,tableId,sessionId,productId)=>
  JSON.stringify([company.tenantId,company.id,branchId,tableId,sessionId,productId]);
const slot=(scope,namespace='add')=>{
 if(!['add','partial','stock-create','stock-adjust','pos-sale'].includes(namespace))throw Error('INVALID_PENDING_NAMESPACE');
 return (namespace==='add'?prefix:'planora.food.pending-'+namespace+'.v1:')+encodeURIComponent(scope);
};
export function prepareFoodPendingAdd(storage,scope,payload,newKey,namespace='add'){
  if(typeof scope!=='string'||!scope||typeof payload!=='string'||!payload)throw Error('INVALID_PENDING_ADD');
  const saved=storage.getItem(slot(scope,namespace));
  if(saved!==null){
    let existing;
    try{existing=JSON.parse(saved);}catch{throw Error('PENDING_ADD_INVALID');}
    if(!existing||typeof existing.key!=='string'||!uuid.test(existing.key)
       ||typeof existing.payload!=='string')throw Error('PENDING_ADD_INVALID');
    if(existing.payload!==payload)throw Error('PENDING_ADD_CONFLICT');
    return {key:existing.key,replayed:true};
  }
  const key=newKey();
  if(!uuid.test(key))throw Error('INVALID_PENDING_ADD_KEY');
  storage.setItem(slot(scope,namespace),JSON.stringify({payload,key}));
  return {key,replayed:false};
}
export function clearFoodPendingAdd(storage,scope,key,namespace='add'){
  try{
    const name=slot(scope,namespace),saved=storage.getItem(name);
    if(saved&&JSON.parse(saved)?.key===key){storage.removeItem(name);return true;}
  }catch{/* A failed cleanup results in a safe replay, not a duplicated sale. */}
  return false;
}

// Financial receipts are isolated from food-item pending intentions.
export const prepareFoodPendingPartial=(storage,scope,payload,newKey)=>prepareFoodPendingAdd(storage,scope,payload,newKey,'partial');
export const clearFoodPendingPartial=(storage,scope,key)=>clearFoodPendingAdd(storage,scope,key,'partial');

// Stock adjustments and creations must be retried with their original intent after a lost response.
export const prepareFoodPendingStockCreate=(storage,scope,payload,newKey)=>prepareFoodPendingAdd(storage,scope,payload,newKey,'stock-create');
export const clearFoodPendingStockCreate=(storage,scope,key)=>clearFoodPendingAdd(storage,scope,key,'stock-create');
export const prepareFoodPendingStockAdjust=(storage,scope,payload,newKey)=>prepareFoodPendingAdd(storage,scope,payload,newKey,'stock-adjust');
export const clearFoodPendingStockAdjust=(storage,scope,key)=>clearFoodPendingAdd(storage,scope,key,'stock-adjust');

export const prepareFoodPendingPos=(storage,scope,payload,newKey)=>prepareFoodPendingAdd(storage,scope,payload,newKey,'pos-sale');
export const clearFoodPendingPos=(storage,scope,key)=>clearFoodPendingAdd(storage,scope,key,'pos-sale');
export function readFoodPendingPos(storage,scope){
 const raw=storage.getItem(slot(scope,'pos-sale'));
 if(raw===null)return null;
 let pending;try{pending=JSON.parse(raw);}catch{throw Error('PENDING_POS_INVALID');}
 if(!pending||typeof pending.key!=='string'||!uuid.test(pending.key)
    ||typeof pending.payload!=='string'||pending.payload.length>8192||!pending.payload)
   throw Error('PENDING_POS_INVALID');
 return {key:pending.key,payload:pending.payload};
}
