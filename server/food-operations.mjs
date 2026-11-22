import { randomUUID } from 'node:crypto'
import { stockPlanForOrder, consumeOrderStock, restoreOrderStock } from './food-inventory.mjs'
import { cleanText, failure, foodEvent, foodWrite, isBody, MANAGERS, positiveInt, SERVICE, UUID } from './food-core.mjs'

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

export function createFoodProduct(db, actor, companyId, body) {
  if (!bodyValid(body,['name','categoryId','priceCents']) ||
      !cleanText(body.name,80,2) || !UUID.test(body.categoryId) || !positiveInt(body.priceCents))
    return failure('INVALID_PRODUCT')
  return foodWrite(db,actor,companyId,MANAGERS,'product.create',body,({companyId,actorId,now}) => {
    if (!db.prepare('SELECT 1 FROM food_categories WHERE company_id=? AND id=?').get(companyId,body.categoryId))
      return failure('CATEGORY_NOT_FOUND',404)
    const id=randomUUID(),name=cleanText(body.name,80,2)
    db.prepare('INSERT INTO food_products(company_id,id,category_id,name,price_cents,created_at) VALUES(?,?,?,?,?,?)')
      .run(companyId,id,body.categoryId,name,body.priceCents,now)
    foodEvent(db,companyId,actorId,'product.created',id,{name,priceCents:body.priceCents},now)
    return {product:{id,name,categoryId:body.categoryId,priceCents:body.priceCents,active:true}}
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
  if (!isBody(body,['idempotencyKey','checkId','channel','customerName','deliveryAddress','items','confirmed'],
      ['idempotencyKey','channel','items','confirmed']) ||
      !['table','delivery'].includes(body.channel) || body.confirmed !== true ||
      !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30 ||
      body.items.some(line => !isBody(line,['productId','quantity'],['productId','quantity']) ||
        !UUID.test(line.productId) || !positiveInt(line.quantity,99)) ||
      new Set(body.items.map(x=>x.productId)).size !== body.items.length)
    return failure('INVALID_ORDER')
  if (body.channel === 'table' && (!UUID.test(body.checkId) || body.customerName !== undefined || body.deliveryAddress !== undefined))
    return failure('INVALID_ORDER')
  if (body.channel === 'delivery' && (body.checkId !== undefined ||
      !cleanText(body.customerName,80,2) || !cleanText(body.deliveryAddress,200,8)))
    return failure('INVALID_ORDER')

  const roles=body.channel === 'table' ? SERVICE : MANAGERS
  return foodWrite(db,actor,companyId,roles,'order.create',body,({companyId,actorId,now}) => {
    const check=body.channel === 'table'
      ? db.prepare('SELECT id,guest_name,status FROM food_checks WHERE company_id=? AND id=?')
        .get(companyId,body.checkId) : null
    if (body.channel === 'table' && (!check || check.status !== 'open'))
      return failure('CHECK_NOT_OPEN',409)
    // Once a split payment starts, never silently increase the bill.
    if (check && db.prepare('SELECT 1 FROM food_payments WHERE company_id=? AND check_id=? AND voided_at IS NULL LIMIT 1')
      .get(companyId,check.id)) return failure('CHECK_HAS_PAYMENTS',409)

    const lines=[]
    let total=0
    for (const item of body.items) {
      const product=db.prepare('SELECT id,name,price_cents,active FROM food_products WHERE company_id=? AND id=?')
        .get(companyId,item.productId)
      if (!product || product.active !== 1) return failure('PRODUCT_UNAVAILABLE',409)
      total += product.price_cents * item.quantity
      if (!Number.isSafeInteger(total) || total > 100000000) return failure('ORDER_TOTAL_TOO_LARGE')
      lines.push({productId:product.id,name:product.name,quantity:item.quantity,unitPriceCents:product.price_cents})
    }

    // Plan and validate every ingredient before creating a bill or print job.
    // BEGIN IMMEDIATE prevents concurrent waiters from both claiming the last unit.
    const stockPlan=stockPlanForOrder(db,companyId,body.items)
    if(stockPlan.error)return stockPlan
    const id=randomUUID(), customerName=check?.guest_name ?? cleanText(body.customerName,80,2)
    const address=body.channel === 'delivery' ? cleanText(body.deliveryAddress,200,8) : null
    db.prepare("INSERT INTO food_orders(company_id,id,check_id,channel,customer_name,delivery_address,status,total_cents,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,'confirmed',?,?,?,?)")
      .run(companyId,id,check?.id??null,body.channel,customerName,address,total,actorId,now,now)
    const insert=db.prepare('INSERT INTO food_order_items(company_id,order_id,position,product_id,name,quantity,unit_price_cents) VALUES(?,?,?,?,?,?,?)')
    for (const [i,line] of lines.entries())
      insert.run(companyId,id,i+1,line.productId,line.name,line.quantity,line.unitPriceCents)
    consumeOrderStock(db,companyId,id,actorId,now,stockPlan)
    const jobId=randomUUID()
    db.prepare("INSERT INTO food_print_jobs(company_id,id,order_id,status,created_at,updated_at) VALUES(?,?,?,'queued',?,?)")
      .run(companyId,jobId,id,now,now)
    foodEvent(db,companyId,actorId,'order.confirmed',id,
      {channel:body.channel,items:lines.length,totalCents:total,printJobId:jobId},now)
    return {order:{id,channel:body.channel,checkId:check?.id??null,customerName,totalCents:total,
      status:'confirmed',createdAt:now,printJobId:jobId}}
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
    const order=db.prepare('SELECT channel,status,assigned_courier FROM food_orders WHERE company_id=? AND id=?').get(companyId,orderId)
    if (!order || order.channel!=='delivery') return failure('DELIVERY_NOT_FOUND',404)
    const recovering=order.status==='dispatched' && !isFoodCourier(db,companyId,order.assigned_courier)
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
    const order=db.prepare('SELECT assigned_courier,status,channel FROM food_orders WHERE company_id=? AND id=?')
      .get(companyId,orderId)
    if (!order || order.channel!=='delivery' || order.assigned_courier!==actorId)
      return failure('DELIVERY_NOT_FOUND',404)
    if (order.status!=='dispatched') return failure('DELIVERY_NOT_DISPATCHED',409)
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
