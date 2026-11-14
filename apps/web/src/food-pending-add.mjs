// Mutation IDs are persisted before sending bytes. No personally identifying data is stored.
const prefix='planora.food.pending-add.v1:';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const pendingFoodAddScope=(company,branchId,tableId,sessionId,productId)=>
  JSON.stringify([company.tenantId,company.id,branchId,tableId,sessionId,productId]);
const slot=scope=>prefix+encodeURIComponent(scope);
export function prepareFoodPendingAdd(storage,scope,payload,newKey){
  if(typeof scope!=='string'||!scope||typeof payload!=='string'||!payload)throw Error('INVALID_PENDING_ADD');
  const saved=storage.getItem(slot(scope));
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
  storage.setItem(slot(scope),JSON.stringify({payload,key}));
  return {key,replayed:false};
}
export function clearFoodPendingAdd(storage,scope,key){
  try{
    const name=slot(scope),saved=storage.getItem(name);
    if(saved&&JSON.parse(saved)?.key===key){storage.removeItem(name);return true;}
  }catch{/* A failed cleanup results in a safe replay, not a duplicated sale. */}
  return false;
}
