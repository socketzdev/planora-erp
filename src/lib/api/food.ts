import { requestWithMethod } from "./request"

export type FoodRole = "owner" | "manager" | "waiter" | "cashier" | "courier"
export type FoodCategory = { id: string; name: string }
export type FoodProduct = { id: string; name: string; categoryId: string; priceCents: number; active: number | boolean }
export type FoodTable = { id: string; number: number; label: string; checkId: string | null; guestName: string | null; openedAt: number | null }
export type FoodCheck = { id: string; tableId: string; guestName: string; openedAt: number; status?: string }
export type FoodOrder = {
  id: string; checkId: string | null; channel: "table" | "delivery"; customerName: string
  deliveryAddress: string | null; status: "confirmed" | "preparing" | "ready" | "dispatched" | "delivered" | "cancelled"
  totalCents: number; courierId: string | null; createdAt: number; updatedAt: number; tableNumber: number | null
}
export type FoodPrintJob = { id: string; orderId: string; status: "queued" | "claimed" | "confirmed" | "failed" | "uncertain"; attempts: number; createdAt: number; customerName: string; channel: string; lastError: string | null }
export type FoodEvent = { id: string; event: string; entityId: string; createdAt: number; actorEmail: string; details: Record<string, unknown> }
export type FoodSnapshot = {
  companyId: string; role: FoodRole; canWrite: boolean; licenseStatus: string
  summary: { occupiedTables: number; totalTables: number; openChecks: number; ordersToday: number; pendingPrints: number | null }
  categories: FoodCategory[]; products: FoodProduct[]; tables: FoodTable[]; checks: FoodCheck[]
  orders: FoodOrder[]; printJobs: FoodPrintJob[]
  couriers: {userId: string; email: string}[]
  printer: {paperWidthMm: 58 | 80} | null
}
export type FoodReceipt = {
  orderId: string; companyName: string; customerName: string; channel: "table" | "delivery"
  tableNumber: number | null; deliveryAddress: string | null; createdAt: number
  totalCents: number; paperWidthMm: 58 | 80; heading: string
  items: {name: string; quantity: number; unit_price_cents: number}[]
}
export type FoodOfflineCommand =
  | {kind:"check"; payload:{idempotencyKey:string;checkId:string;tableId:string;guestName:string}}
  | {kind:"order"; payload:{idempotencyKey:string;checkId:string;channel:"table";items:{productId:string;quantity:number}[];confirmed:true}}

const base=(companyId:string)=>"/api/tenants/"+encodeURIComponent(companyId)+"/food"
const op=()=>crypto.randomUUID()

export const foodClient={
  snapshot:(companyId:string)=>requestWithMethod<{snapshot:FoodSnapshot}>(base(companyId)+"/snapshot"),
  deliveries:(companyId:string)=>requestWithMethod<{deliveries:Pick<FoodOrder,"id"|"customerName"|"deliveryAddress"|"status"|"totalCents"|"createdAt"|"updatedAt">[];canWrite:boolean}>(base(companyId)+"/deliveries"),
  logs:(companyId:string)=>requestWithMethod<{events:FoodEvent[]}>(base(companyId)+"/logs"),
  category:(companyId:string,name:string)=>requestWithMethod(base(companyId)+"/categories","POST",{name,idempotencyKey:op()}),
  product:(companyId:string,categoryId:string,name:string,priceCents:number)=>requestWithMethod(base(companyId)+"/products","POST",{categoryId,name,priceCents,idempotencyKey:op()}),
  table:(companyId:string,number:number)=>requestWithMethod(base(companyId)+"/tables","POST",{number,idempotencyKey:op()}),
  check:(companyId:string,payload:Extract<FoodOfflineCommand,{kind:"check"}>["payload"])=>
    requestWithMethod<{check:FoodCheck}>(base(companyId)+"/checks","POST",payload),
  order:(companyId:string,payload:Extract<FoodOfflineCommand,{kind:"order"}>["payload"])=>
    requestWithMethod<{order:Pick<FoodOrder,"id"|"channel"|"checkId"|"customerName"|"totalCents"|"status"|"createdAt"> & {printJobId:string}}>(base(companyId)+"/orders","POST",payload),
  deliveryOrder:(companyId:string,customerName:string,deliveryAddress:string,items:{productId:string;quantity:number}[],idempotencyKey=op())=>>
    requestWithMethod(base(companyId)+"/orders","POST",{channel:"delivery",customerName,deliveryAddress,items,confirmed:true,idempotencyKey}),
  status:(companyId:string,orderId:string,status:FoodOrder["status"])=>
    requestWithMethod(base(companyId)+"/orders/"+encodeURIComponent(orderId)+"/status","PATCH",{status,idempotencyKey:op()}),
  assign:(companyId:string,orderId:string,courierId:string)=>
    requestWithMethod(base(companyId)+"/orders/"+encodeURIComponent(orderId)+"/courier","PATCH",{courierId,idempotencyKey:op()}),
  completeDelivery:(companyId:string,orderId:string,idempotencyKey=op())=>
    requestWithMethod(base(companyId)+"/deliveries/"+encodeURIComponent(orderId)+"/complete","PATCH",{confirmed:true,idempotencyKey}),
  closeCheck:(companyId:string,checkId:string)=>
    requestWithMethod(base(companyId)+"/checks/"+encodeURIComponent(checkId)+"/close","PATCH",{confirmed:true,idempotencyKey:op()}),
  printPayload:(companyId:string,jobId:string)=>requestWithMethod<{job:{id:string;status:string};receipt:FoodReceipt}>(base(companyId)+"/print-jobs/"+encodeURIComponent(jobId)),
  printAction:(companyId:string,jobId:string,action:"claim"|"confirm"|"fail"|"retry")=>
    requestWithMethod(base(companyId)+"/print-jobs/"+encodeURIComponent(jobId),"PATCH",{action,idempotencyKey:op(),...(["confirm","retry"].includes(action)?{confirmed:true}:{})}),
  printer:(companyId:string,paperWidthMm:58|80)=>
    requestWithMethod(base(companyId)+"/printer","PATCH",{paperWidthMm,idempotencyKey:op()}),
}
export const brl=(cents:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100)
