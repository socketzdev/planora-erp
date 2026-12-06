import { foodDeliveryZones } from './food-delivery-service.mjs'
import { accessForCompany } from './subscriptions.mjs'
import { foodAccess, failure, MANAGERS, PRINT_OPERATORS, UUID } from './food-core.mjs'
import { printJobPayload } from './food-print.mjs'

const ORDER_PAGE_SIZE=100
const DELIVERY_PAGE_SIZE=60

function readPage(raw) {
  const text=String(raw)
  return /^[1-9]\d{0,6}$/.test(text) ? Number(text) : null
}

export function foodSnapshot(db,user,companyId,requestedPage=1) {
  const scope=foodAccess(db,user,companyId,['owner','manager','waiter','cashier'])
  if (scope.error) return scope
  const ordersPage=readPage(requestedPage)
  if (ordersPage===null) return failure('INVALID_FOOD_PAGE')
  const categories=db.prepare('SELECT id,name FROM food_categories WHERE company_id=? ORDER BY sort_order,id LIMIT 100').all(companyId)
  // Each device gets an availability hint. The authoritative stock check
  // still runs inside the order transaction, especially after offline replay.
  const products=db.prepare(
    "SELECT p.id,p.category_id AS categoryId,"+
    " CASE WHEN p.size IS NULL THEN p.name ELSE p.name || ' · ' || p.size END AS name,"+
    " p.name AS baseName,p.size,p.price_cents AS priceCents,p.active,p.print_station AS station,"+
    " EXISTS(SELECT 1 FROM food_product_ingredients r WHERE r.company_id=p.company_id AND r.product_id=p.id) AS stockTracked,"+
    " (p.active=1 AND NOT EXISTS(SELECT 1 FROM food_product_ingredients r"+
    " JOIN food_stock_items s ON s.company_id=r.company_id AND s.id=r.stock_item_id"+
    " WHERE r.company_id=p.company_id AND r.product_id=p.id"+
    " AND (s.quantity<r.quantity_per_unit OR s.active=0))) AS stockAvailable"+
    " FROM food_products p WHERE p.company_id=? ORDER BY p.name,p.id LIMIT 300"
  ).all(companyId)
  const tables=db.prepare("SELECT t.id,t.number,t.label,ch.id AS checkId,ch.guest_name AS guestName,ch.opened_at AS openedAt FROM food_tables t LEFT JOIN food_checks ch ON ch.company_id=t.company_id AND ch.table_id=t.id AND ch.status='open' WHERE t.company_id=? ORDER BY t.number LIMIT 200")
    .all(companyId)
  const checks=db.prepare("SELECT id,table_id AS tableId,guest_name AS guestName,opened_at AS openedAt FROM food_checks WHERE company_id=? AND status='open' ORDER BY opened_at LIMIT 200")
    .all(companyId)
  // Old unfinished tickets must remain actionable even when history grows.
  const orderRows=db.prepare(`
    SELECT o.id,o.check_id AS checkId,o.channel,o.customer_name AS customerName,
      o.delivery_address AS deliveryAddress,o.status,o.total_cents AS totalCents,
      o.delivery_zone AS deliveryZone,o.delivery_fee_cents AS deliveryFeeCents,o.delivery_eta_at AS deliveryEtaAt,
      o.delivery_failure AS deliveryFailure,o.delivery_returned_at AS deliveryReturnedAt,
      CASE WHEN u.active=1 AND m.tenant_role='courier' THEN o.assigned_courier END AS courierId,
      o.created_at AS createdAt,o.updated_at AS updatedAt,t.number AS tableNumber
    FROM food_orders o
    LEFT JOIN food_checks ch ON ch.company_id=o.company_id AND ch.id=o.check_id
    LEFT JOIN food_tables t ON t.company_id=ch.company_id AND t.id=ch.table_id
    LEFT JOIN company_memberships m ON m.company_id=o.company_id AND m.user_id=o.assigned_courier
    LEFT JOIN users u ON u.id=m.user_id
    WHERE o.company_id=? AND (?=0 OR o.channel='table')
    ORDER BY (o.status IN ('confirmed','preparing') OR
      (o.channel='delivery' AND o.delivery_returned_at IS NULL AND o.status IN ('ready','dispatched'))) DESC,o.created_at DESC,o.id DESC
    LIMIT ? OFFSET ?
  `).all(companyId,scope.tenant.role==='waiter'?1:0,ORDER_PAGE_SIZE+1,(ordersPage-1)*ORDER_PAGE_SIZE)
  const orders=orderRows.slice(0,ORDER_PAGE_SIZE)
  const canManage=MANAGERS.includes(scope.tenant.role)
  const canPrint=PRINT_OPERATORS.includes(scope.tenant.role)
  const printJobs=canPrint ? db.prepare("SELECT j.id,j.order_id AS orderId,j.station,j.status,j.attempts,j.created_at AS createdAt,j.lease_until AS leaseUntil,j.last_error AS lastError,o.customer_name AS customerName,o.channel FROM food_print_jobs j JOIN food_orders o ON o.company_id=j.company_id AND o.id=j.order_id WHERE j.company_id=? ORDER BY (j.status IN ('uncertain','claimed','failed') AND COALESCE(j.last_error,'')!='ORDER_CANCELLED') DESC,(j.status='queued') DESC,j.created_at DESC,j.id DESC LIMIT 100")
    .all(companyId) : []
  const couriers=canManage ? db.prepare("SELECT m.user_id AS userId,u.email FROM company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=? AND m.tenant_role='courier' AND u.active=1 ORDER BY u.email LIMIT 100")
    .all(companyId) : []
  const printer=canPrint ? db.prepare('SELECT paper_width_mm AS paperWidthMm FROM food_print_settings WHERE company_id=?').get(companyId) ?? {paperWidthMm:80} : null
  const subscription=accessForCompany(db,companyId)
  const summary={
    occupiedTables:tables.filter(table=>Boolean(table.checkId)).length,
    totalTables:tables.length,
    openChecks:checks.length,
    ordersToday:db.prepare('SELECT COUNT(*) AS count FROM food_orders WHERE company_id=? AND created_at>=?')
      .get(companyId,Date.now()-86400000).count,
    pendingPrints:canPrint ? db.prepare("SELECT COUNT(*) AS count FROM food_print_jobs WHERE company_id=? AND status IN ('queued','claimed','failed','uncertain') AND COALESCE(last_error,'')!='ORDER_CANCELLED'")
      .get(companyId).count : null
  }
  return {snapshot:{companyId,role:scope.tenant.role,canWrite:subscription.canWrite,
    licenseStatus:subscription.status,summary,categories,products,tables,checks,orders,ordersPage,hasMoreOrders:orderRows.length>ORDER_PAGE_SIZE,printJobs,couriers,printer,deliveryZones:canManage?foodDeliveryZones(db,companyId):[]}}
}

// Restricted order entry read model for couriers. Never expose other customers,
// staff, cash register, stock costs or management orders.
export function foodCourierOrderCatalog(db,user,companyId) {
  const scope=foodAccess(db,user,companyId,['courier'])
  if(scope.error)return scope
  const products=db.prepare(
    "SELECT p.id,CASE WHEN p.size IS NULL THEN p.name ELSE p.name || ' · ' || p.size END AS name,"+
    " p.name AS baseName,p.size,p.price_cents AS priceCents,p.category_id AS categoryId,p.active,"+
    " (NOT EXISTS(SELECT 1 FROM food_product_ingredients r JOIN food_stock_items s"+
    " ON s.company_id=r.company_id AND s.id=r.stock_item_id"+
    " WHERE r.company_id=p.company_id AND r.product_id=p.id"+
    " AND (s.active=0 OR s.quantity<r.quantity_per_unit))) AS stockAvailable"+
    " FROM food_products p WHERE p.company_id=? AND p.active=1 ORDER BY p.name,p.id LIMIT 300"
  ).all(companyId)
  return {catalog:{products,deliveryZones:foodDeliveryZones(db,companyId).filter(zone=>Boolean(zone.active)),
    canWrite:accessForCompany(db,companyId).canWrite}}
}

export function assignedFoodDeliveries(db,user,companyId,tab='all',requestedPage=1) {
  const scope=foodAccess(db,user,companyId,['courier'])
  if (scope.error) return scope
  const page=readPage(requestedPage)
  if (page===null || !['all','active','history'].includes(tab)) return failure('INVALID_FOOD_PAGE')
  const rows=db.prepare(`
    SELECT id,customer_name AS customerName,delivery_address AS deliveryAddress,status,
      total_cents AS totalCents,created_at AS createdAt,updated_at AS updatedAt,
      delivery_zone AS deliveryZone,delivery_fee_cents AS deliveryFeeCents,delivery_eta_at AS deliveryEtaAt,
      delivery_failure AS deliveryFailure,delivery_returned_at AS deliveryReturnedAt
    FROM food_orders WHERE company_id=? AND assigned_courier=? AND channel='delivery'
      AND (?='all' OR (status IN ('delivered','cancelled') OR delivery_returned_at IS NOT NULL)=(?='history'))
    ORDER BY (status IN ('delivered','cancelled') OR delivery_returned_at IS NOT NULL),created_at DESC,id DESC LIMIT ? OFFSET ?
  `).all(companyId,user.id,tab,tab,DELIVERY_PAGE_SIZE+1,(page-1)*DELIVERY_PAGE_SIZE)
  return {deliveries:rows.slice(0,DELIVERY_PAGE_SIZE),page,hasMore:rows.length>DELIVERY_PAGE_SIZE,
    canWrite:accessForCompany(db,companyId).canWrite}
}

export function readFoodKds(db,user,companyId,station='all',now=Date.now()) {
  const scope=foodAccess(db,user,companyId,['owner','manager','waiter','cashier'])
  if (scope.error) return scope
  if (!['all','kitchen','bar'].includes(station)) return failure('INVALID_FOOD_PAGE')
  // Open tickets only, oldest first. Ready tickets stay visible awaiting
  // pickup; cancelled/delivered orders leave the screen.
  const orders=db.prepare(`
    SELECT o.id,o.channel,o.customer_name AS customerName,o.status,
      o.total_cents AS totalCents,o.created_at AS createdAt,o.updated_at AS updatedAt,
      t.number AS tableNumber,
      EXISTS(SELECT 1 FROM food_print_jobs j WHERE j.company_id=o.company_id AND j.order_id=o.id
        AND j.status IN ('queued','claimed','failed','uncertain')
        AND COALESCE(j.last_error,'')!='ORDER_CANCELLED') AS printPending
    FROM food_orders o
    LEFT JOIN food_checks ch ON ch.company_id=o.company_id AND ch.id=o.check_id
    LEFT JOIN food_tables t ON t.company_id=ch.company_id AND t.id=ch.table_id
    WHERE o.company_id=? AND o.status IN ('confirmed','preparing','ready')
      AND (?='all' OR EXISTS(SELECT 1 FROM food_order_items i
        WHERE i.company_id=o.company_id AND i.order_id=o.id AND i.print_station=?))
    ORDER BY o.created_at ASC,o.id ASC LIMIT 100
  `).all(companyId,station,station)
  const itemRows=db.prepare(
    'SELECT order_id AS orderId,position,product_id AS productId,name,quantity,' +
    'unit_price_cents AS unitPriceCents,print_station AS station,note FROM food_order_items ' +
    'WHERE company_id=? AND (?=\'all\' OR print_station=?) ORDER BY order_id,position'
  ).all(companyId,station,station)
  const itemsByOrder=new Map()
  for (const item of itemRows) {
    if (!itemsByOrder.has(item.orderId)) itemsByOrder.set(item.orderId,[])
    itemsByOrder.get(item.orderId).push(item)
  }
  const tickets=orders.map(order=>({
    ...order,printPending:order.printPending===1,
    elapsedSeconds:Math.max(0,Math.floor((now-order.createdAt)/1000)),
    statusSeconds:Math.max(0,Math.floor((now-order.updatedAt)/1000)),
    items:itemsByOrder.get(order.id)??[],
  }))
  return {kds:{tickets,station,now}}
}

export function recentFoodEvents(db,user,companyId) {
  const scope=foodAccess(db,user,companyId,MANAGERS)
  if (scope.error) return scope
  const events=db.prepare("SELECT e.id,e.event,e.entity_id AS entityId,e.created_at AS createdAt,u.email AS actorEmail,e.details_json AS detailsJson FROM food_events e JOIN users u ON u.id=e.actor_id WHERE e.company_id=? ORDER BY e.created_at DESC,e.id DESC LIMIT 100")
    .all(companyId).map(({detailsJson,...event})=>({...event,details:JSON.parse(detailsJson||'{}')}))
  return {events}
}

export function readFoodPrintQueue(db,user,companyId,station='all',review='0',rawPage=1) {
  const scope=foodAccess(db,user,companyId,PRINT_OPERATORS)
  if(scope.error)return scope
  const page=readPage(rawPage)
  if(!page||!['all','bar','kitchen'].includes(station)||!['0','1'].includes(review))
    return failure('INVALID_FOOD_PAGE')
  const size=30
  const jobs=db.prepare(`
    SELECT j.id,j.order_id AS orderId,j.station,j.status,j.attempts,j.created_at AS createdAt,
      j.lease_until AS leaseUntil,j.last_error AS lastError,o.customer_name AS customerName,o.channel
    FROM food_print_jobs j JOIN food_orders o ON o.company_id=j.company_id AND o.id=j.order_id
    WHERE j.company_id=? AND (?='all' OR j.station=? OR j.station='all')
      AND (?='0' OR (COALESCE(j.last_error,'')!='ORDER_CANCELLED' AND
        (j.status IN ('uncertain','failed') OR (j.status='claimed' AND j.lease_until<=?))))
    ORDER BY (j.status IN ('queued','claimed','failed','uncertain') AND COALESCE(j.last_error,'')!='ORDER_CANCELLED') DESC,
      j.created_at DESC,j.id DESC LIMIT ? OFFSET ?
  `).all(companyId,station,station,review,Date.now(),size+1,(page-1)*size)
  return {jobs:jobs.slice(0,size),page,hasMore:jobs.length>size}
}

export function readFoodPrintPayload(db,user,companyId,jobId) {
  const scope=foodAccess(db,user,companyId,PRINT_OPERATORS)
  if (scope.error) return scope
  if (!UUID.test(jobId)) return failure('PRINT_JOB_NOT_FOUND',404)
  const result=printJobPayload(db,companyId,jobId,user.id)
  return result ? result : failure('PRINT_JOB_NOT_FOUND',404)
}
