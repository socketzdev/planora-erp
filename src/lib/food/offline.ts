import type { FoodOfflineCommand, FoodOrderItem, FoodSnapshot } from "@/lib/api/food"
import { foodClient } from "@/lib/api/food"
import { AuthApiError } from "@/lib/api/request"

// Only drafts and minimal menu/table data are stored locally. No session tokens,
// passwords, payment instruments, fiscal documents or API responses are cached.
const DATABASE = "planora-food-offline-v1"
const SCOPE = "planora-food-offline-scope-v1"
const SHIFT_MS = 8 * 60 * 60 * 1000
export type OfflineScope={userId:string;companyId:string;companyName:string;role:"waiter";savedAt:number}
export type PendingFoodCommand=FoodOfflineCommand & {id:string;userId:string;companyId:string;createdAt:number;error?:string;errorCode?:string;edited?:boolean;originalId?:string}
type OfflineSnapshot={key:string;savedAt:number;snapshot:FoodSnapshot}

function openDb():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DATABASE,1)
    request.onupgradeneeded=()=>{
      const db=request.result
      if(!db.objectStoreNames.contains("queue"))db.createObjectStore("queue",{keyPath:"id"})
      if(!db.objectStoreNames.contains("snapshots"))db.createObjectStore("snapshots",{keyPath:"key"})
    }
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error??new Error("Não foi possível abrir a fila local."))
  })
}

async function store<T>(name:"queue"|"snapshots",mode:IDBTransactionMode,run:(objectStore:IDBObjectStore,resolve:(value:T)=>void,reject:(error:unknown)=>void)=>void):Promise<T>{
  const db=await openDb()
  return new Promise<T>((resolve,reject)=>{
    const transaction=db.transaction(name,mode)
    const objectStore=transaction.objectStore(name)
    let completed=false
    let value:T|undefined
    const done=(result:T)=>{value=result;completed=true}
    run(objectStore,done,reject)
    transaction.oncomplete=()=>{db.close(); if(completed)resolve(value as T);else reject(new Error("Operação local incompleta."))}
    transaction.onerror=()=>{db.close();reject(transaction.error)}
    transaction.onabort=()=>{db.close();reject(transaction.error)}
  })
}
const scopeKey=(userId:string,companyId:string)=>userId+":"+companyId

function minimalFoodSnapshot(snapshot:FoodSnapshot):FoodSnapshot{
  return {...snapshot,orders:[],printJobs:[],couriers:[],deliveryZones:[],printer:null,
    tables:snapshot.tables.map(table=>({...table,guestName:null})),checks:[]}
}

export async function saveFoodSnapshot(userId:string,companyId:string,snapshot:FoodSnapshot):Promise<void>{
  // Do not persist delivery addresses, audit logs or the administrative view.
  const minimal=minimalFoodSnapshot(snapshot)
  await store<void>("snapshots","readwrite",(s,done)=>{s.put({key:scopeKey(userId,companyId),snapshot:minimal,savedAt:Date.now()} satisfies OfflineSnapshot);done()})
}
export async function offlineFoodSnapshot(userId:string,companyId:string):Promise<OfflineSnapshot|null>{
  return store<OfflineSnapshot|null>("snapshots","readonly",(s,done,reject)=>{
    const request=s.get(scopeKey(userId,companyId))
    request.onsuccess=()=>{
      const cached=request.result as OfflineSnapshot|undefined
      done(cached ? {...cached,snapshot:minimalFoodSnapshot(cached.snapshot)} : null)
    }
    request.onerror=()=>reject(request.error)
  })
}

export async function enqueueFoodCommand(userId:string,companyId:string,command:FoodOfflineCommand):Promise<PendingFoodCommand>{
  const entry:PendingFoodCommand={...command,id:command.payload.idempotencyKey,userId,companyId,createdAt:Date.now()}
  // IndexedDB transaction commit is the durability boundary. Do not report
  // "saved" before oncomplete, and never silently discard a conflicting key.
  await store<void>("queue","readwrite",(s,done,reject)=>{
    const lookup=s.get(entry.id)
    lookup.onsuccess=()=>{
      const prior=lookup.result as PendingFoodCommand|undefined
      if(prior){
        if(prior.userId!==userId || prior.companyId!==companyId || prior.kind!==entry.kind ||
          JSON.stringify(prior.payload)!==JSON.stringify(entry.payload)){
          reject(new Error("Já existe uma operação diferente com esta chave."))
          return
        }
      }else s.add(entry)
      done()
    }
  })
  return entry
}
export async function pendingFoodCommands(userId:string,companyId:string):Promise<PendingFoodCommand[]>{
  const all=await store<PendingFoodCommand[]>("queue","readonly",(s,done,reject)=>{
    const request=s.getAll()
    request.onsuccess=()=>done(request.result as PendingFoodCommand[])
    request.onerror=()=>reject(request.error)
  })
  const scoped=all.filter(item=>item.userId===userId && item.companyId===companyId)
    .sort((a,b)=>a.createdAt-b.createdAt || (a.originalId??a.id).localeCompare(b.originalId??b.id))
  const openings=new Map(scoped.filter(item=>item.kind==="check").map(item=>[item.payload.checkId,item]))
  // The opening must precede its orders even when two timestamps tie or the device clock changes.
  return [...new Set(scoped.flatMap(item=>{
    const opening=openings.get(item.payload.checkId)
    return opening ? [opening,item] : [item]
  }))]
}
async function discardFoodCommand(id:string){
  await store<void>("queue","readwrite",(s,done)=>{s.delete(id);done()})
}
const reviewableErrors=new Set([
  "TABLE_OCCUPIED","TABLE_NOT_FOUND","CHECK_ID_CONFLICT","CHECK_NOT_OPEN","CHECK_HAS_PAYMENTS","CHECK_HAS_SHARES",
  "PRODUCT_UNAVAILABLE","INSUFFICIENT_STOCK","STOCK_LIMIT_REACHED","ORDER_TOTAL_TOO_LARGE",
  "INVALID_ORDER","INVALID_CHECK",
])

async function withQueueLock<T>(userId:string,companyId:string,work:()=>Promise<T>):Promise<T>{
  return navigator.locks ? await navigator.locks.request(DATABASE+":"+scopeKey(userId,companyId),work) : work()
}

export function resolveFoodConflict(userId:string,companyId:string,id:string):Promise<void>{
  return withQueueLock(userId,companyId,()=>store<void>("queue","readwrite",(s,done,reject)=>{
    const lookup=s.getAll()
    lookup.onsuccess=()=>{
      const items=(lookup.result as PendingFoodCommand[]).filter(item=>item.userId===userId&&item.companyId===companyId)
      const conflict=items.find(item=>item.id===id&&item.error)
      if(!conflict){reject(new Error("Este conflito já foi atualizado."));return}
      for(const item of items){
        if(item.id===id || (conflict.kind==="check" && item.payload.checkId===conflict.payload.checkId))s.delete(item.id)
      }
      done()
    }
  }))
}

const editableConflicts=new Set(["PRODUCT_UNAVAILABLE","INSUFFICIENT_STOCK","STOCK_LIMIT_REACHED","INVALID_ORDER","ORDER_TOTAL_TOO_LARGE"])

export function canEditFoodConflict(command:PendingFoodCommand):boolean{
  return command.kind==="order" && editableConflicts.has(command.errorCode??"")
}

function markFoodConflict(id:string,reason:AuthApiError){
  return store<void>("queue","readwrite",(s,done)=>{
    const lookup=s.get(id)
    lookup.onsuccess=()=>{
      if(lookup.result)s.put({...lookup.result,error:reason.message,errorCode:reason.code})
      done()
    }
  })
}

export function editFoodConflict(userId:string,companyId:string,id:string,items:FoodOrderItem[]){
  return withQueueLock(userId,companyId,()=>store<void>("queue","readwrite",(s,done,reject)=>{
    const lookup=s.get(id)
    lookup.onsuccess=()=>{
      const prior=lookup.result as PendingFoodCommand|undefined
      if(!prior||prior.kind!=="order"||prior.userId!==userId||prior.companyId!==companyId||!canEditFoodConflict(prior)){
        reject(new Error("Este pedido já foi atualizado."))
        return
      }
      const key=crypto.randomUUID()
      s.add({...prior,id:key,payload:{...prior.payload,items,idempotencyKey:key},
        error:undefined,errorCode:undefined,edited:true,originalId:prior.originalId??prior.id})
      s.delete(id)
      done()
    }
  }))
}

export function retrySingleFoodOrder(userId:string,companyId:string,id:string){
  return withQueueLock(userId,companyId,async()=>{
    const queue=await pendingFoodCommands(userId,companyId)
    const index=queue.findIndex(item=>item.id===id)
    const command=queue[index]
    if(!command||command.kind!=="order")throw new Error("Pedido já atualizado.")
    if(queue.slice(0,index).some(item=>item.payload.checkId===command.payload.checkId))
      throw new Error("Envie primeiro as operações anteriores desta comanda.")
    try{await sendFoodCommand(companyId,command)}
    catch(reason){
      if(reason instanceof AuthApiError&&reviewableErrors.has(reason.code))await markFoodConflict(id,reason)
      throw reason
    }
    await discardFoodCommand(id)
  })
}

export async function sendFoodCommand(companyId:string,command:FoodOfflineCommand){
  const received=command.kind==="check"
    ? (await foodClient.check(companyId,command.payload))?.check?.id===command.payload.checkId
    : Boolean((await foodClient.order(companyId,command.payload))?.order?.id)
  if(!received)throw new AuthApiError("UNCONFIRMED_ACK","O servidor não confirmou este comando. Confira a conexão e tente sincronizar novamente.")
}

export function synchronizeFoodCommands(userId:string,companyId:string){
  return withQueueLock(userId,companyId,async()=>{
    const commands=await pendingFoodCommands(userId,companyId)
    const blocked=new Set<string>()
    let completed=0
    let conflicts=0
    for(const command of commands){
      const checkId=command.payload.checkId
      if(blocked.has(checkId))continue
      try{
        await sendFoodCommand(companyId,command)
      }catch(reason){
        if(!(reason instanceof AuthApiError) || !reviewableErrors.has(reason.code))throw reason
        await markFoodConflict(command.id,reason)
        blocked.add(checkId)
        conflicts++
        continue
      }
      await discardFoodCommand(command.id)
      completed++
    }
    return {completed,conflicts}
  })
}

export function rememberFoodWaiterScope(scope:Omit<OfflineScope,"savedAt">){
  localStorage.setItem(SCOPE,JSON.stringify({...scope,savedAt:Date.now()}))
}
export function recoverFoodWaiterScope():OfflineScope|null {
  try{
    const raw=localStorage.getItem(SCOPE)
    if(!raw)return null
    const scope=JSON.parse(raw) as OfflineScope
    if(scope.role!=="waiter" || !scope.userId || !scope.companyId ||
      !scope.savedAt || Date.now()-scope.savedAt > SHIFT_MS) return null
    return scope
  }catch{return null}
}
export function clearFoodWaiterScope(){
  try{localStorage.removeItem(SCOPE)}catch{/* Storage can be disabled by the browser. */}
}

export function registerFoodOfflineShell(){
  if("serviceWorker" in navigator && (location.protocol==="https:" || location.hostname==="localhost")){
    void navigator.serviceWorker.register("/food-sw.js").then(async()=>{
      const ready=await navigator.serviceWorker.ready
      const urls=performance.getEntriesByType("resource").map(entry=>{
        try{return new URL(entry.name).pathname}catch{return ""}
      }).filter(path=>/^\/assets\/[^?]+(?:\.js|\.css|\.woff2?)$/i.test(path))
      ready.active?.postMessage({type:"CACHE_SHELL_ASSETS",urls:[...new Set(urls)]})
    }).catch(()=>{/* offline remains usable while page stays open */})
  }
}
