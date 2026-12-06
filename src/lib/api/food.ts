import { requestWithMethod } from "./request"

export type FoodRole = "owner" | "manager" | "waiter" | "cashier" | "courier"
export type FoodPrintStation = "kitchen" | "bar"
export const stationLabel = { kitchen:"Cozinha", bar:"Bar", all:"Comanda inteira" } as const
export type FoodCategory = { id: string; name: string }
export const FOOD_PIZZA_SIZES = ["P","M","G","GG","EGG"] as const
export type FoodPizzaSize = typeof FOOD_PIZZA_SIZES[number]
export type FoodSizePrice = {size:FoodPizzaSize;priceCents:number}
export type FoodProduct = { id: string; name: string; baseName?: string; size?: FoodPizzaSize|null; categoryId: string; priceCents: number; active: number | boolean; stockTracked?: number | boolean; stockAvailable?: number | boolean; station: FoodPrintStation }
export type FoodTable = { id: string; number: number; label: string; checkId: string | null; guestName: string | null; openedAt: number | null }
export type FoodCheck = { id: string; tableId: string; guestName: string; openedAt: number; status?: string }
export type FoodClosePreview={checkId:string;status:"open"|"closed";tableNumber:number;guestName:string;orderCount:number;pendingOrders:number;totalCents:number;paidCents:number;remainingCents:number;canClose:boolean}
export type FoodOrder = {
  id: string; checkId: string | null; channel: "table" | "delivery" | "counter"; customerName: string
  deliveryAddress: string | null; status: "confirmed" | "preparing" | "ready" | "dispatched" | "delivered" | "cancelled"
  deliveryZone: string | null; deliveryFeeCents: number; deliveryEtaAt: number | null
  deliveryFailure: string | null; deliveryReturnedAt: number | null
  totalCents: number; courierId: string | null; createdAt: number; updatedAt: number; tableNumber: number | null
}
export type FoodDelivery = Pick<FoodOrder,"id"|"customerName"|"deliveryAddress"|"status"|"totalCents"|"createdAt"|"updatedAt"|
  "deliveryZone"|"deliveryFeeCents"|"deliveryEtaAt"|"deliveryFailure"|"deliveryReturnedAt">
export type FoodDeliveryZone = {id:string;name:string;feeCents:number;etaMinutes:number;active:number|boolean}
export type FoodCourierOrderCatalog = {products:Pick<FoodProduct,"id"|"name"|"categoryId"|"priceCents"|"active"|"stockAvailable">[];deliveryZones:FoodDeliveryZone[];canWrite:boolean}
export type FoodCheckLine = {position:number;name:string;quantity:number;note:string|null;unitPriceCents:number}
export type FoodCheckHistory = {check:FoodCheck&{tableNumber:number};orders:(Pick<FoodOrder,"id"|"status"|"totalCents"|"createdAt">&{items:FoodCheckLine[]})[];page:number;hasMore:boolean;totalCents:number}
export type FoodShareItem = {orderId:string;position:number;quantity:number}
export type FoodShare = {id:string;label:string;amountCents:number;remainingCents:number;items:(FoodShareItem&{name:string})[]}
export type FoodSharePlan = {mode:"clear"} | {mode:"equal"|"items";people:{label:string;items?:FoodShareItem[]}[]}
export type FoodOrderItem = {productId:string;quantity:number;note?:string}
export type FoodPrintJob = { station: FoodPrintStation|"all"; id: string; orderId: string; status: "queued" | "claimed" | "confirmed" | "failed" | "uncertain"; attempts: number; createdAt: number; customerName: string; channel: string; lastError: string | null; leaseUntil: number | null }
export type FoodEvent = { id: string; event: string; entityId: string; createdAt: number; actorEmail: string; details: Record<string, unknown> }
export type FoodSnapshot = {
  companyId: string; role: FoodRole; canWrite: boolean; licenseStatus: string
  summary: { occupiedTables: number; totalTables: number; openChecks: number; ordersToday: number; pendingPrints: number | null }
  categories: FoodCategory[]; products: FoodProduct[]; tables: FoodTable[]; checks: FoodCheck[]
  orders: FoodOrder[]; ordersPage: number; hasMoreOrders: boolean; printJobs: FoodPrintJob[]
  couriers: {userId: string; email: string}[]
  printer: {paperWidthMm: 58 | 80} | null
  deliveryZones: FoodDeliveryZone[]
}
export type FoodReceipt = {
  orderId: string; companyName: string; customerName: string; channel: "table" | "delivery" | "counter"
  tableNumber: number | null; deliveryAddress: string | null; createdAt: number
  totalCents: number; station: FoodPrintStation|"all"; deliveryFeeCents:number; paperWidthMm: 58 | 80; heading: string
  items: {name: string; quantity: number; unit_price_cents: number; note:string|null}[]
}
export type FoodCashShift = {
  id: string; status: "open" | "closed"; openedAt: number; openedBy: string
  openingCashCents: number; expectedCashCents: number
  countedCashCents: number | null; differenceCents: number | null
  closedAt: number | null; closedBy: string | null
}
export type FoodCashAccount = {
  targetType: "check" | "delivery" | "counter"; targetId: string; status: string
  guestName?: string; customerName?: string; tableNumber?: number
  openedAt?: number; totalCents: number; paidCents: number; remainingCents: number; shares?:FoodShare[]
}
export type FoodCashPayment = {
  id: string; shiftId: string; targetType: "check" | "delivery" | "counter"
  checkId: string | null; orderId: string | null; method: "cash" | "pix" | "card"
  amountCents: number; verification: "manual_operator_attestation"
  externalReference: string | null; shareLabel:string|null; recordedAt: number; voidedAt: number | null; operatorEmail: string
}
export type FoodCashRegister = {
  companyId: string; canWrite: boolean; shift: FoodCashShift | null
  checks: FoodCashAccount[]; deliveries: FoodCashAccount[]; counterOrders: FoodCashAccount[]; payments: FoodCashPayment[]
  movements: {id:string;direction:"in"|"out";amountCents:number;reason:string;createdAt:number}[]
  lastShifts: FoodCashShift[]; paymentDisclaimer: string
}

export type FoodStockItem = {
  id:string;name:string;unit:"g"|"ml"|"un";quantity:number;minimumQuantity:number;active:number|boolean;updatedAt:number;salesConsumption7d:number
}
export type FoodRecipe = {productId:string;stockItemId:string;quantityPerUnit:number}
export type FoodStockMovement = {
  id:string;stockItemId:string;stockName:string;delta:number
  reason:"purchase"|"correction"|"waste"|"sale"|"cancel_return"
  orderId:string|null;note:string|null;createdAt:number;actorEmail:string
}
export type FoodInventory = {
  companyId:string;items:FoodStockItem[];recipes:FoodRecipe[]
  movements:FoodStockMovement[];lowCount:number;trackedProducts:number
}
export type FoodExpense = {id:string;description:string;category:"supplies"|"rent"|"staff"|"utilities"|"other";amountCents:number;occurredAt:number}
export type FoodExpenses = {totalCents:number;byCategory:Record<FoodExpense["category"],number>;items:FoodExpense[];recording:"manual_operator_attestation"}
export type FoodReport = {
  companyId:string;periodDays:7|30;windowStart:number;windowEnd:number
  orders:{accepted:number;cancelled:number;totalCents:number;tableOrders:number;deliveryOrders:number}
  payments:{totalCents:number;byMethod:{cash:number;pix:number;card:number};verification:string;disclaimer:string}
  popularItems:{productId:string;name:string;quantity:number;orderValueCents:number}[]
  expenses:FoodExpenses
  stock:{lowCount:number;trackedProducts:number;items:number}
  operations:{pendingPrintJobs:number}
}

export type FoodKdsTicket = {
  id: string; channel: "table" | "delivery" | "counter"; customerName: string
  status: "confirmed" | "preparing" | "ready"; totalCents: number
  createdAt: number; updatedAt: number; tableNumber: number | null
  printPending: boolean; elapsedSeconds: number; statusSeconds: number
  items: {orderId: string; position: number; productId: string; name: string; quantity: number; unitPriceCents: number; station: FoodPrintStation; note: string | null}[]
}
export type FoodKds = { tickets: FoodKdsTicket[]; station: "all" | FoodPrintStation; now: number }

export type FoodOfflineCommand =
  | {kind:"check"; payload:{idempotencyKey:string;checkId:string;tableId:string;guestName:string}}
  | {kind:"order"; payload:{idempotencyKey:string;checkId:string;channel:"table";items:FoodOrderItem[];confirmed:true}}

const base=(companyId:string)=>"/api/tenants/"+encodeURIComponent(companyId)+"/food"
const op=()=>crypto.randomUUID()

export const foodClient={
  snapshot:(companyId:string,ordersPage=1)=>requestWithMethod<{snapshot:FoodSnapshot}>(base(companyId)+"/snapshot?ordersPage="+ordersPage),
  register:(companyId:string)=>requestWithMethod<{register:FoodCashRegister}>(base(companyId)+"/register"),
  inventory:(companyId:string)=>requestWithMethod<{inventory:FoodInventory}>(base(companyId)+"/inventory"),
  report:(companyId:string,days:7|30)=>requestWithMethod<{report:FoodReport}>(base(companyId)+"/reports/"+days),
  expenses:(companyId:string,days:7|30)=>requestWithMethod<{expenses:FoodExpenses}>(base(companyId)+"/expenses?days="+days),
  recordExpense:(companyId:string,description:string,category:FoodExpense["category"],amountCents:number,idempotencyKey=op())=>
    requestWithMethod<{expense:FoodExpense}>(base(companyId)+"/expenses","POST",{description,category,amountCents,idempotencyKey}),
  createStockItem:(companyId:string,payload:{name:string;unit:"g"|"ml"|"un";minimumQuantity:number;idempotencyKey:string})=>
    requestWithMethod<{item:FoodStockItem}>(base(companyId)+"/inventory/items","POST",payload),
  adjustStock:(companyId:string,itemId:string,payload:{delta:number;reason:"purchase"|"correction"|"waste";note:string;idempotencyKey:string})=>
    requestWithMethod<{item:FoodStockItem}>(base(companyId)+"/inventory/items/"+encodeURIComponent(itemId)+"/adjust","POST",payload),
  setRecipe:(companyId:string,productId:string,payload:{stockItemId:string;quantityPerUnit:number;idempotencyKey:string})=>
    requestWithMethod<{recipe:FoodRecipe}>(base(companyId)+"/inventory/products/"+encodeURIComponent(productId)+"/ingredient","PATCH",payload),
  fiscalStatus:(companyId:string)=>requestWithMethod<{fiscal:{status:string;canIssue:false;realInvoiceIssued:false;credentialsConfigured:false;message:string}}>(base(companyId)+"/fiscal/status"),
  openShift:(companyId:string,openingCashCents:number,idempotencyKey=op())=>
    requestWithMethod<{shift:FoodCashShift}>(base(companyId)+"/register/shifts","POST",{openingCashCents,idempotencyKey}),
  closeShift:(companyId:string,shiftId:string,countedCashCents:number,idempotencyKey=op())=>
    requestWithMethod<{shift:FoodCashShift}>(base(companyId)+"/register/shifts/"+encodeURIComponent(shiftId)+"/close","PATCH",{countedCashCents,confirmed:true,idempotencyKey}),
  recordPayment:(companyId:string,payload:{
    targetType:"check"|"delivery"|"counter";targetId:string;method:"cash"|"pix"|"card";amountCents:number
    externalReference?:string;shareId?:string;idempotencyKey:string;confirmed:true
  })=>requestWithMethod<{payment:FoodCashPayment;balance:FoodCashAccount}>(base(companyId)+"/register/payments","POST",payload),
  voidPayment:(companyId:string,paymentId:string,reason:string,idempotencyKey=op())=>
    requestWithMethod(base(companyId)+"/register/payments/"+encodeURIComponent(paymentId)+"/void","PATCH",{reason,confirmed:true,idempotencyKey}),
  cashMovement:(companyId:string,direction:"in"|"out",amountCents:number,reason:string,idempotencyKey=op())=>
    requestWithMethod(base(companyId)+"/register/movements","POST",{direction,amountCents,reason,idempotencyKey}),

  courierOrderCatalog:(companyId:string)=>requestWithMethod<{catalog:FoodCourierOrderCatalog}>(base(companyId)+"/order-catalog"),
  deliveries:(companyId:string,tab:"active"|"history",page:number)=>requestWithMethod<{deliveries:FoodDelivery[];canWrite:boolean;hasMore:boolean}>(base(companyId)+"/deliveries?tab="+tab+"&page="+page),
  logs:(companyId:string)=>requestWithMethod<{events:FoodEvent[]}>(base(companyId)+"/logs"),
  category:(companyId:string,name:string)=>requestWithMethod(base(companyId)+"/categories","POST",{name,idempotencyKey:op()}),
  product:(companyId:string,categoryId:string,name:string,priceCents:number)=>requestWithMethod(base(companyId)+"/products","POST",{categoryId,name,priceCents,idempotencyKey:op()}),
  sizedProduct:(companyId:string,categoryId:string,name:string,sizes:FoodSizePrice[])=>
    requestWithMethod<{products:FoodProduct[]}>(base(companyId)+"/products","POST",
      {categoryId,name,sizes,idempotencyKey:op()}),
  table:(companyId:string,number:number)=>requestWithMethod(base(companyId)+"/tables","POST",{number,idempotencyKey:op()}),
  check:(companyId:string,payload:Extract<FoodOfflineCommand,{kind:"check"}>["payload"])=>
    requestWithMethod<{check:FoodCheck}>(base(companyId)+"/checks","POST",payload),
  order:(companyId:string,payload:Extract<FoodOfflineCommand,{kind:"order"}>["payload"])=>
    requestWithMethod<{order:Pick<FoodOrder,"id"|"channel"|"checkId"|"customerName"|"totalCents"|"status"|"createdAt"> & {printJobId:string}}>(base(companyId)+"/orders","POST",payload),
  deliveryOrder:(companyId:string,customerName:string,deliveryAddress:string,items:FoodOrderItem[],idempotencyKey=op(),quote?:{deliveryZoneId:string;expectedDeliveryFeeCents:number})=>
    requestWithMethod(base(companyId)+"/orders","POST",{channel:"delivery",customerName,deliveryAddress,items,confirmed:true,idempotencyKey,...quote}),
  counterOrder:(companyId:string,items:FoodOrderItem[],idempotencyKey=op(),customerName?:string)=>
    requestWithMethod(base(companyId)+"/orders","POST",{channel:"counter",items,confirmed:true,idempotencyKey,...(customerName?{customerName}:{})}),
  kds:(companyId:string,station:"all"|FoodPrintStation="all")=>
    requestWithMethod<{kds:FoodKds}>(base(companyId)+"/kds?station="+station),
  status:(companyId:string,orderId:string,status:FoodOrder["status"])=>
    requestWithMethod(base(companyId)+"/orders/"+encodeURIComponent(orderId)+"/status","PATCH",{status,idempotencyKey:op()}),
  assign:(companyId:string,orderId:string,courierId:string)=>
    requestWithMethod(base(companyId)+"/orders/"+encodeURIComponent(orderId)+"/courier","PATCH",{courierId,idempotencyKey:op()}),
  completeDelivery:(companyId:string,orderId:string,idempotencyKey:string=op())=>
    requestWithMethod(base(companyId)+"/deliveries/"+encodeURIComponent(orderId)+"/complete","PATCH",{confirmed:true,idempotencyKey}),
  closePreview:(companyId:string,checkId:string)=>
    requestWithMethod<{preview:FoodClosePreview}>(base(companyId)+"/checks/"+encodeURIComponent(checkId)+"/close-preview"),
  closeCheck:(companyId:string,checkId:string,idempotencyKey:string=op())=>
    requestWithMethod(base(companyId)+"/checks/"+encodeURIComponent(checkId)+"/close","PATCH",{confirmed:true,idempotencyKey}),
  printQueue:(companyId:string,station:string,review:boolean,page:number)=>
    requestWithMethod<{jobs:FoodPrintJob[];page:number;hasMore:boolean}>(base(companyId)+"/print-jobs?"+new URLSearchParams({station,review:String(Number(review)),page:String(page)})),
  printPayload:(companyId:string,jobId:string)=>requestWithMethod<{job:{id:string;status:string;attempts:number;canStart:boolean;canResolve:boolean};receipt:FoodReceipt}>(base(companyId)+"/print-jobs/"+encodeURIComponent(jobId)),
  printAction:(companyId:string,jobId:string,action:"claim"|"start"|"confirm"|"fail"|"retry"|"review"|"acknowledge")=>
    requestWithMethod<{printJob:{status:string;started?:boolean};receipt?:FoodReceipt}>(base(companyId)+"/print-jobs/"+encodeURIComponent(jobId),"PATCH",{action,idempotencyKey:op(),...(["confirm","retry","acknowledge"].includes(action)?{confirmed:true}:{})}),
  checkHistory:(companyId:string,checkId:string,page=1)=>
    requestWithMethod<FoodCheckHistory>(base(companyId)+"/checks/"+encodeURIComponent(checkId)+"?page="+page),
  moveCheck:(companyId:string,id:string,tableId:string)=>
    requestWithMethod(base(companyId)+"/checks/"+encodeURIComponent(id)+"/table","PATCH",{tableId,idempotencyKey:op()}),
  moveOrder:(companyId:string,id:string,checkId:string)=>
    requestWithMethod(base(companyId)+"/orders/"+encodeURIComponent(id)+"/check","PATCH",{checkId,idempotencyKey:op()}),
  splitOptions:(companyId:string,id:string)=>
    requestWithMethod<{items:(FoodCheckLine&{orderId:string})[];hasMore:boolean}>(base(companyId)+"/checks/"+encodeURIComponent(id)+"/shares"),
  splitCheck:(companyId:string,id:string,plan:FoodSharePlan)=>
    requestWithMethod<{shares:FoodShare[]}>(base(companyId)+"/checks/"+encodeURIComponent(id)+"/shares","PATCH",{...plan,idempotencyKey:op()}),
  printStation:(companyId:string,id:string,station:FoodPrintStation)=>
    requestWithMethod(base(companyId)+"/products/"+encodeURIComponent(id)+"/print-station","PATCH",{station,idempotencyKey:op()}),
  saveZone:(companyId:string,zone:Omit<FoodDeliveryZone,"id"|"active">&{id?:string;active:boolean})=>
    requestWithMethod(base(companyId)+"/delivery/zones","POST",{...zone,idempotencyKey:op()}),
  failDelivery:(companyId:string,id:string,reason:string,key:string=op())=>
    requestWithMethod(base(companyId)+"/deliveries/"+encodeURIComponent(id)+"/fail","PATCH",{reason,idempotencyKey:key}),
  returnDelivery:(companyId:string,id:string)=>
    requestWithMethod(base(companyId)+"/deliveries/"+encodeURIComponent(id)+"/return","PATCH",{confirmed:true,idempotencyKey:op()}),
  production:(companyId:string,outputId:string,quantity:number,ingredients:{id:string;quantity:number}[],note:string,idempotencyKey:string=op())=>
    requestWithMethod(base(companyId)+"/inventory/batches","POST",{outputId,quantity,ingredients,note,idempotencyKey}),
  countStock:(companyId:string,id:string,expected:number,counted:number,note:string,idempotencyKey:string=op())=>
    requestWithMethod(base(companyId)+"/inventory/items/"+encodeURIComponent(id)+"/count","POST",{expected,counted,note,idempotencyKey}),
  printer:(companyId:string,paperWidthMm:58|80)=>
    requestWithMethod(base(companyId)+"/printer","PATCH",{paperWidthMm,idempotencyKey:op()}),
}
export const brl=(cents:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100)
