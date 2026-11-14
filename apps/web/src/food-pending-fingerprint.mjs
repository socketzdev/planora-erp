// Privacy-preserving mutation retry record: only a SHA-256 fingerprint and UUID
// are saved locally. Names, addresses, phone numbers and notes never enter this store.
const prefix='planora.food.pending-fingerprint.v1:';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const namespaces=new Set(['delivery','reservation']);
const keyFor=(namespace,scope)=>{
 if(!namespaces.has(namespace)||typeof scope!=='string'||!scope||scope.length>1000)
  throw Error('INVALID_PENDING_SCOPE');
 return prefix+namespace+':'+encodeURIComponent(scope);
};
const decode=(value)=>{
 let data;try{data=JSON.parse(value);}catch{throw Error('INVALID_PENDING_RECORD');}
 if(!data||typeof data.key!=='string'||!uuid.test(data.key)
  ||typeof data.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(data.fingerprint))
  throw Error('INVALID_PENDING_RECORD');
 return data;
};
export async function preparePendingFingerprint(storage,namespace,scope,payload,newKey,subtle=globalThis.crypto?.subtle){
 const slot=keyFor(namespace,scope);
 if(typeof payload!=='string'||!payload||payload.length>20000||!subtle?.digest)
  throw Error('INVALID_PENDING_PAYLOAD');
 const digest=new Uint8Array(await subtle.digest('SHA-256',new TextEncoder().encode(payload)));
 const fingerprint=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
 if(fingerprint.length!==64)throw Error('INVALID_FINGERPRINT');
 const raw=storage.getItem(slot);
 if(raw!==null){
  const saved=decode(raw);
  if(saved.fingerprint!==fingerprint)throw Error('PENDING_PAYLOAD_MISMATCH');
  return {key:saved.key,replayed:true};
 }
 const key=newKey();
 if(!uuid.test(key))throw Error('INVALID_PENDING_KEY');
 storage.setItem(slot,JSON.stringify({fingerprint,key}));
 return {key,replayed:false};
}
export function clearPendingFingerprint(storage,namespace,scope,key){
 try{
  const slot=keyFor(namespace,scope),raw=storage.getItem(slot);
  if(raw!==null&&decode(raw).key===key){storage.removeItem(slot);return true;}
 }catch{/* Fail safe: retaining a UUID can only replay the previous request. */}
 return false;
}
export function hasPendingFingerprint(storage,namespace,scope){
 const raw=storage.getItem(keyFor(namespace,scope));
 return raw===null?false:Boolean(decode(raw));
}
