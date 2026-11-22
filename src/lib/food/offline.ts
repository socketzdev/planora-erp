import type { FoodOfflineCommand, FoodSnapshot } from "@/lib/api/food"
import { foodClient } from "@/lib/api/food"

// Only drafts and minimal menu/table data are stored locally. No session tokens,
// passwords, payment instruments, fiscal documents or API responses are cached.
const DATABASE = "planora-food-offline-v1"
const SCOPE = "planora-food-offline-scope-v1"
const SHIFT_MS = 8 * 60 * 60 * 1000
export type OfflineScope={userId:string;companyId:string;companyName:string;role:"waiter";savedAt:number}
export type PendingFoodCommand=FoodOfflineCommand & {id:string;userId:string;companyId:string;createdAt:number;error?:string}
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

export async function saveFoodSnapshot(userId:string,companyId:string,snapshot:FoodSnapshot):Promise<void>{
  // Do not persist delivery addresses, audit logs or the administrative view.
  const minimal:FoodSnapshot={...snapshot,orders:[],printJobs:[],couriers:[],printer:null}
  await store<void>("snapshots","readwrite",(s,done)=>{s.put({key:scopeKey(userId,companyId),snapshot:minimal,savedAt:Date.now()} satisfies OfflineSnapshot);done()})
}
export async function offlineFoodSnapshot(userId:string,companyId:string):Promise<OfflineSnapshot|null>{
  return store<OfflineSnapshot|null>("snapshots","readonly",(s,done,reject)=>{
    const request=s.get(scopeKey(userId,companyId))
    request.onsuccess=()=>done((request.result as OfflineSnapshot|undefined)??null)
    request.onerror=()=>reject(request.error)
  })
}

export async function enqueueFoodCommand(userId:string,companyId:string,command:FoodOfflineCommand):Promise<PendingFoodCommand>{
  const entry:PendingFoodCommand={...command,id:command.payload.idempotencyKey,userId,companyId,createdAt:Date.now()}
  // IndexedDB transaction commit is the durability boundary. Do not report
  // "saved" before oncomplete, and never silently discard a conflicting key.
  await store<void>("queue","readwrite",(s,done)=>{s.add(entry);done()})
  return entry
}
export async function pendingFoodCommands(userId:string,companyId:string):Promise<PendingFoodCommand[]>{
  const all=await store<PendingFoodCommand[]>("queue","readonly",(s,done,reject)=>{
    const request=s.getAll()
    request.onsuccess=()=>done(request.result as PendingFoodCommand[])
    request.onerror=()=>reject(request.error)
  })
  return all.filter(item=>item.userId===userId && item.companyId===companyId)
    .sort((a,b)=>a.createdAt-b.createdAt || a.id.localeCompare(b.id))
}
async function discardFoodCommand(id:string){
  await store<void>("queue","readwrite",(s,done)=>{s.delete(id);done()})
}
export async function synchronizeFoodCommands(userId:string,companyId:string,onProgress?:(done:number,total:number)=>void){
  const commands=await pendingFoodCommands(userId,companyId)
  let completed=0
  for(const command of commands){
    // The server reauthenticates membership, license and product state for
    // EVERY write. After a conflict, stop: later orders can depend on a check.
    if(command.kind==="check")await foodClient.check(companyId,command.payload)
    else await foodClient.order(companyId,command.payload)
    await discardFoodCommand(command.id)
    completed++
    onProgress?.(completed,commands.length)
  }
  return completed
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
export function clearFoodWaiterScope(){localStorage.removeItem(SCOPE)}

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
