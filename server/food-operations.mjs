import { checkChangeBlock } from './food-check-service.mjs'
import { quoteFoodDelivery } from './food-delivery-service.mjs'
import { randomUUID } from 'node:crypto'
import { stockPlanForOrder, consumeOrderStock, restoreOrderStock } from './food-inventory.mjs'
import { cleanText, COUNTER_CREATORS, DELIVERY_CREATORS, failure, foodEvent, foodWrite, isBody, MANAGERS, positiveInt, SERVICE, UUID } from './food-core.mjs'

function bodyValid(body, fields, required = fields) {
  return isBody(body,['idempotencyKey',...fields],['idempotencyKey',...required])
}

export function createFoodCategory(db, actor, companyId, body) {
  if (!bodyValid(body,['name']) || !cleanText(body.name,60,2)) return failure('INVALID_CATEGORY')
  return foodWrite(db,actor,companyId,MANAGERS,'category.create',body,({companyId,actorId,now}) => {
    const id=randomUUID(),name=cleanText(body.name,60,2)
    db.prepare('INSERT INTO food_categories(company_id,id,name,sort_order,created_at) VALUES(?,?,?,0,?)')
      .run(companyId,id,name,now)
    foodEvent(db,companyId,actorId,'category.created',id,{name},now)
    return {category:{id,name}}
  })
}

const FOOD_PIZZA_SIZES=['P','M','G','GG','EGG']
const FOOD_PIZZA_SIZE_SET=new Set(FOOD_PIZZA_SIZES)

export function createFoodProduct(db, actor, companyId, body) {
  const sized=Array.isArray(body?.sizes)
  if (!isBody(body,['idempotencyKey','name','categoryId','priceCents','sizes'],
      ['idempotencyKey','name','categoryId']) ||
      !cleanText(body.name,80,2) || !UUID.test(body.categoryId) ||
      (sized
        ? (body.priceCents!==undefined || body.sizes.length<1 || body.sizes.length>5 ||
          body.sizes.some(entry=>!isBody(entry,['size','priceCents'],['size','priceCents']) ||
            !FOOD_PIZZA_SIZE_SET.has(entry.size) || !positiveInt(entry.priceCents)) ||
          new Set(body.sizes.map(entry=>entry.size)).size!==body.sizes.length)
        : (body.sizes!==undefined || !positiveInt(body.priceCents))))
    return failure('INVALID_PRODUCT')

  return foodWrite(db,actor,companyId,MANAGERS,'product.create',body,({companyId,actorId,now}) => {
    if (!db.prepare('SELECT 1 FROM food_categories WHERE company_id=? AND id=?').get(companyId,body.categoryId))
      return failure('CATEGORY_NOT_FOUND',404)
    const name=cleanText(body.name,80,2)
    const entries=sized
      ? [...body.sizes].sort((a,b)=>FOOD_PIZZA_SIZES.indexOf(a.size)-FOOD_PIZZA_SIZES.indexOf(b.size))
      : [{size:null,priceCents:body.priceCents}]
    const insert=db.prepare(
      'INSERT INTO food_products(company_id,id,category_id,name,price_cents,size,created_at) VALUES(?,?,?,?,?,?,?)')
    const exists=db.prepare(
      'SELECT 1 FROM food_products WHERE company_id=? AND category_id=? AND name=? COLLATE NOCASE AND size=?')
    // Check every requested size before the first insert. A late conflict must
    // never leave a half-created pizza in an otherwise successful transaction.
    if(entries.some(entry=>entry.size!==null&&exists.get(companyId,body.categoryId,name,entry.size)))
      return failure('PRODUCT_SIZE_EXISTS',409)
    const products=[]
    for(const entry of entries){
      const id=randomUUID()
      insert.run(companyId,id,body.categoryId,name,entry.priceCents,entry.size,now)
      products.push({id,name:entry.size?name+' · '+entry.size:name,
        baseName:name,size:entry.size,categoryId:body.categoryId,
        priceCents:entry.priceCents,active:true})
    }
    foodEvent(db,companyId,actorId,'product.created',products[0].id,
      {name,sizes:entries.map(entry=>entry.size),count:products.length},now)
    return sized ? {products,product:products[0]} : {product:products[0]}
  })
}

export function createFoodTable(db,actor,companyId,body) {
  if (!isBody(body,['idempotencyKey','number','label'],['idempotencyKey','number']) ||
      !positiveInt(body.number,9999) ||
      (body.label !== undefined && !cleanText(body.label,40))) return failure('INVALID_TABLE')
  return foodWrite(db,actor,companyId,MANAGERS,'table.create',body,({companyId,actorId,now}) => {
    if (db.prepare('SELECT 1 FROM food_tables WHERE company_id=? AND number=?').get(companyId,body.number))
      return failure('TABLE_EXISTS',409)
    const id=randomUUID(),label=body.label ? cleanText(body.label,40) : 'Mesa '+body.number
    db.prepare('INSERT INTO food_tables(company_id,id,number,label,created_at) VALUES(?,?,?,?,?)')
      .run(companyId,id,body.number,label,now)
    foodEvent(db,companyId,actorId,'table.created',id,{number:body.number},now)
    return {table:{id,number:body.number,label}}
  })
}

export function openFoodCheck(db,actor,companyId,body) {
  if (!bodyValid(body,['checkId','tableId','guestName']) ||
      !UUID.test(body.checkId) || !UUID.test(body.tableId) || !cleanText(body.guestName,80,2))
    return failure('INVALID_CHECK')
  return foodWrite(db,actor,companyId,SERVICE,'check.open',body,({companyId,actorId,now}) => {
    if (!db.prepare('SELECT 1 FROM food_tables WHERE company_id=? AND id=?').get(companyId,body.tableId))
      return failure('TABLE_NOT_FOUND',404)
    if (db.prepare("SELECT 1 FROM food_checks WHERE company_id=? AND table_id=? AND status='open'").get(companyId,body.tableId))
      return failure('TABLE_OCCUPIED',409)
    if (db.prepare('SELECT 1 FROM food_checks WHERE company_id=? AND id=?').get(companyId,body.checkId))
      return failure('CHECK_ID_CONFLICT',409)
    const guestName=cleanText(body.guestName,80,2)
    db.prepare("INSERT INTO food_checks(company_id,id,table_id,guest_name,status,opened_by,opened_at) VALUES(?,?,?,?,'open',?,?)")
      .run(companyId,body.checkId,body.tableId,guestName,actorId,now)
    foodEvent(db,companyId,actorId,'check.opened',body.checkId,{tableId:body.tableId},now)
    return {check:{id:body.checkId,tableId:body.tableId,guestName,openedAt:now,status:'open'}}
  })
}

// Every price is snapshotted from the server catalogue. A browser cannot set
// totals, prices, printed status or which company receives a food order.
export function submitFoodOrder(db,actor,companyId,body) {
  if (!isBody(body,['idempotencyKey','checkId','channel','customerName','deliveryAddress','deliveryZoneId','expectedDeliveryFeeCents','items','confirmed'],
      ['idempotencyKey','channel','items','confirmed']) ||
      !['table','delivery','counter'].includes(body.channel) || body.confirmed !== true ||
      !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30 ||
      body.items.some(line => !isBody(line,['productId','quantity','note'],['productId','quantity']) ||
        !UUID.test(line.productId) || !positiveInt(line.quantity,99) || (line.note!==undefined && !cleanText(line.note,160))) ||
      new Set(body.items.map(x=>x.productId)).size !== body.items.length)
    return failure('INVALID_ORDER')
  if (body.channel === 'table' && (!UUID.test(body.checkId) || body.customerName !== undefined || body.deliveryAddress !== undefined || body.deliveryZoneId!==undefined || body.expectedDeliveryFeeCents!==undefined))
    return failure('INVALID_ORDER')
  if (body.channel === 'counter' && (body.checkId !== undefined || body.deliveryAddress !== undefined ||
      body.deliveryZoneId !== undefined || body.expectedDeliveryFeeCents !== undefined ||
      (body.customerName !== undefined && !cleanText(body.customerName,80,2))))
    return failure('INVALID_ORDER')
  if (body.channel === 'delivery' && (body.checkId !== undefined ||
      !cleanText(body.customerName,80,2) || !cleanText(body.deliveryAddress,200,8) ||
      (body.deliveryZoneId!==undefined&&!UUID.test(body.deliveryZoneId)) ||
      (body.expectedDeliveryFeeCents!==undefined&&(!Number.isInteger(body.expectedDeliveryFeeCents)||body.expectedDeliveryFeeCents<0))))
    return failure('INVALID_ORDER')

  const roles=body.channel === 'table' ? SERVICE : body.channel === 'delivery' ? DELIVERY_CREATORS : COUNTER_CREATORS
  return foodWrite(db,actor,companyId,roles,'order.create',body,({companyId,actorId,now}) => {
    const check=body.channel === 'table'
      ? db.prepare('SELECT id,guest_name,status FROM food_checks WHERE company_id=? AND id=?')
        .get(companyId,body.checkId) : null
    if (body.channel === 'table' && (!check || check.status !== 'open'))
      return failure('CHECK_NOT_OPEN',409)
    const blocked=check ? checkChangeBlock(db,companyId,check.id) : null
    if(blocked)return failure(blocked,409)

    const quote=body.channel==='delivery' ? quoteFoodDelivery(db,companyId,body.deliveryZoneId) :
      {name:null,feeCents:0,etaMinutes:null}
    if(quote.error)return quote
    if(body.expectedDeliveryFeeCents!==undefined&&body.expectedDeliveryFeeCents!==quote.feeCents)
      return failure('DELIVERY_FEE_CHANGED',409)
    const lines=[]
    let total=quote.feeCents
    for (const item of body.items) {
      const product=db.prepare('SELECT id,name,price_cents,active,print_station,size FROM food_products WHERE company_id=? AND id=?')
        .get(companyId,item.productId)
      if (!product || product.active !== 1) return failure('PRODUCT_UNAVAILABLE',409)
      total += product.price_cents * item.quantity
      if (!Number.isSafeInteger(total) || total > 100000000) return failure('ORDER_TOTAL_TOO_LARGE')
      lines.push({productId:product.id,name:product.size?product.name+' · '+product.size:product.name,
        quantity:item.quantity,unitPriceCents:product.price_cents,station:product.print_station,
        note:item.note===undefined?null:cleanText(item.note,160)})
    }

    // Plan and validate every ingredient before creating a bill or print job.
    // BEGIN IMMEDIATE prevents concurrent waiters from both claiming the last unit.
    const stockPlan=stockPlanForOrder(db,companyId,body.items)
    if(stockPlan.error)return stockPlan
    const id=randomUUID(), customerName=check?.guest_name ??
      (body.channel==='counter' ? (body.customerName===undefined ? 'Balcão' : cleanText(body.customerName,80,2)) :
        cleanText(body.customerName,80,2))
    const address=body.channel === 'delivery' ? cleanText(body.deliveryAddress,200,8) : null
    db.prepare("INSERT INTO food_orders(company_id,id,check_id,channel,customer_name,delivery_address,status,total_cents,created_by,created_at,updated_at,delivery_zone,delivery_fee_cents,delivery_eta_at) VALUES(?,?,?,?,?,?,'confirmed',?,?,?,?,?,?,?)")
      .run(companyId,id,check?.id??null,body.channel,customerName,address,total,actorId,now,now,quote.name,quote.feeCents,quote.etaMinutes===null?null:now+quote.etaMinutes*60000)
    const insert=db.prepare('INSERT INTO food_order_items(company_id,order_id,position,product_id,name,quantity,unit_price_cents,print_station,note) VALUES(?,?,?,?,?,?,?,?,?)')
    for (const [i,line] of lines.entries())
      insert.run(companyId,id,i+1,line.productId,line.name,line.quantity,line.unitPriceCents,line.station,line.note)
    consumeOrderStock(db,companyId,id,actorId,now,stockPlan)
    const jobIds=[]
    const print=db.prepare("INSERT INTO food_print_jobs(company_id,id,order_id,station,status,created_at,updated_at) VALUES(?,?,?,?,'queued',?,?)")
    for(const station of new Set(lines.map(line=>line.station))){
      const jobId=randomUUID()
      jobIds.push(jobId)
      print.run(companyId,jobId,id,station,now,now)
    }
    foodEvent(db,companyId,actorId,'order.confirmed',id,
      {channel:body.channel,items:lines.length,totalCents:total,printJobId:jobIds[0],printJobIds:jobIds},now)
    return {order:{id,channel:body.channel,checkId:check?.id??null,customerName,totalCents:total,
      status:'confirmed',createdAt:now,printJobId:jobIds[0],printJobIds:jobIds}}
  })
}

function isFoodCourier(db,companyId,courierId) {
  return courierId!==null && Boolean(db.prepare(
    "SELECT 1 FROM company_memberships m JOIN users u ON u.id=m.user_id " +
    "WHERE m.company_id=? AND m.user_id=? AND m.tenant_role='courier' AND u.active=1"
  ).get(companyId,courierId))
}

export function advanceFoodOrder(db,actor,companyId,orderId,body) {
  if (!UUID.test(orderId) || !bodyValid(body,['status']) ||
      !['preparing','ready','dispatched','cancelled'].includes(body.status))
    return failure('INVALID_ORDER_STATUS')
  return foodWrite(db,actor,companyId,MANAGERS,'order.status:'+orderId,body,({companyId,actorId,now}) => {
    const row=db.prepare('SELECT * FROM food_orders WHERE company_id=? AND id=?').get(companyId,orderId)
    if (!row) return failure('ORDER_NOT_FOUND',404)
    const next={confirmed:'preparing',preparing:'ready',ready:row.channel==='delivery'?'dispatched':null}
    const expected=next[row.status]
    if (body.status==='cancelled' && !['confirmed','preparing'].includes(row.status))
      return failure('INVALID_ORDER_TRANSITION',409)
    if (body.status==='cancelled') {
      if(row.check_id&&checkChangeBlock(db,companyId,row.check_id)==='CHECK_HAS_SHARES')return failure('CHECK_HAS_SHARES',409)
      const hasPayment = row.channel==='table'
        ? db.prepare('SELECT 1 FROM food_payments WHERE company_id=? AND check_id=? AND voided_at IS NULL LIMIT 1')
          .get(companyId,row.check_id)
        : db.prepare('SELECT 1 FROM food_payments WHERE company_id=? AND order_id=? AND voided_at IS NULL LIMIT 1')
          .get(companyId,orderId)
      if (hasPayment) return failure('ORDER_HAS_PAYMENTS',409)
    }
    if (body.status!=='cancelled' && body.status!==expected)
      return failure('INVALID_ORDER_TRANSITION',409)
    if (body.status==='dispatched' && (row.channel!=='delivery' || !isFoodCourier(db,companyId,row.assigned_courier)))
      return failure('COURIER_REQUIRED',409)
    db.prepare('UPDATE food_orders SET status=?,updated_at=? WHERE company_id=? AND id=?')
      .run(body.status,now,companyId,orderId)
    if (body.status==='cancelled') {
      // After preparation begins, ingredients may already be physically used.
      // Never create fictitious stock through automatic cancellation.
      if (row.status==='confirmed') restoreOrderStock(db,companyId,orderId,actorId,now)
      else foodEvent(db,companyId,actorId,'inventory.cancelled_after_preparation',orderId,
        {restored:false,previousStatus:row.status,requiresPhysicalReview:true},now)
      db.prepare("UPDATE food_print_jobs SET status='failed',last_error='ORDER_CANCELLED',updated_at=? WHERE company_id=? AND order_id=? AND (status='queued' OR (status='claimed' AND started_at IS NULL))")
        .run(now,companyId,orderId)
    }
    foodEvent(db,companyId,actorId,'order.status_changed',orderId,{from:row.status,to:body.status},now)
    return {order:{id:orderId,status:body.status}}
  })
}

export function assignFoodCourier(db,actor,companyId,orderId,body) {
  if (!UUID.test(orderId) || !bodyValid(body,['courierId']) || !UUID.test(body.courierId))
    return failure('INVALID_COURIER')
  return foodWrite(db,actor,companyId,MANAGERS,'delivery.assign:'+orderId,body,({companyId,actorId,now}) => {
    const order=db.prepare('SELECT channel,status,assigned_courier,delivery_failed_at FROM food_orders WHERE company_id=? AND id=?').get(companyId,orderId)
    if (!order || order.channel!=='delivery') return failure('DELIVERY_NOT_FOUND',404)
    const recovering=order.delivery_failed_at===null && order.status==='dispatched' && !isFoodCourier(db,companyId,order.assigned_courier)
    if (!recovering && !['confirmed','preparing','ready'].includes(order.status))
      return failure('DELIVERY_ALREADY_DISPATCHED',409)
    if (!isFoodCourier(db,companyId,body.courierId)) return failure('COURIER_NOT_FOUND',404)
    db.prepare('UPDATE food_orders SET assigned_courier=?,updated_at=? WHERE company_id=? AND id=?')
      .run(body.courierId,now,companyId,orderId)
    foodEvent(db,companyId,actorId,recovering?'delivery.reassigned_after_dispatch':'delivery.assigned',orderId,
      {courierId:body.courierId,previousCourierId:order.assigned_courier},now)
    return {delivery:{id:orderId,courierId:body.courierId}}
  })
}

export function completeFoodDelivery(db,actor,companyId,orderId,body) {
  if (!UUID.test(orderId) || !bodyValid(body,['confirmed']) || body.confirmed!==true)
    return failure('INVALID_DELIVERY_CONFIRMATION')
  return foodWrite(db,actor,companyId,['courier'],'delivery.complete:'+orderId,body,({companyId,actorId,now}) => {
    const order=db.prepare('SELECT assigned_courier,status,channel,delivery_failed_at FROM food_orders WHERE company_id=? AND id=?')
      .get(companyId,orderId)
    if (!order || order.channel!=='delivery' || order.assigned_courier!==actorId)
      return failure('DELIVERY_NOT_FOUND',404)
    if (order.status!=='dispatched'||order.delivery_failed_at!==null) return failure('DELIVERY_NOT_DISPATCHED',409)
    db.prepare("UPDATE food_orders SET status='delivered',updated_at=? WHERE company_id=? AND id=?").run(now,companyId,orderId)
    foodEvent(db,companyId,actorId,'delivery.delivered',orderId,{},now)
    return {delivery:{id:orderId,status:'delivered'}}
  })
}

export function closeFoodCheck(db,actor,companyId,checkId,body) {
  if (!UUID.test(checkId) || !bodyValid(body,['confirmed']) || body.confirmed!==true)
    return failure('INVALID_CHECK_CONFIRMATION')
  return foodWrite(db,actor,companyId,MANAGERS,'check.close:'+checkId,body,({companyId,actorId,now}) => {
    const check=db.prepare("SELECT id FROM food_checks WHERE company_id=? AND id=? AND status='open'").get(companyId,checkId)
    if (!check) return failure('CHECK_NOT_OPEN',409)
    if (db.prepare("SELECT 1 FROM food_orders WHERE company_id=? AND check_id=? AND status NOT IN ('ready','cancelled') LIMIT 1")
      .get(companyId,checkId)) return failure('CHECK_HAS_PENDING_ORDERS',409)
    const total = db.prepare("SELECT COALESCE(SUM(total_cents),0) AS cents FROM food_orders WHERE company_id=? AND check_id=? AND status!='cancelled'")
      .get(companyId,checkId).cents
    const paid = db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS cents FROM food_payments WHERE company_id=? AND check_id=? AND voided_at IS NULL')
      .get(companyId,checkId).cents
    if (total!==paid) return failure('CHECK_PAYMENT_PENDING',409)
    db.prepare("UPDATE food_checks SET status='closed',closed_at=? WHERE company_id=? AND id=?")
      .run(now,companyId,checkId)
    foodEvent(db,companyId,actorId,'check.closed',checkId,
      {fiscalIssued:false,manuallyRecordedPayment:paid>0},now)
    return {check:{id:checkId,status:'closed',closedAt:now}}
  })
}
