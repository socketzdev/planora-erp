import { accessForCompany } from './subscriptions.mjs'
import { foodAccess, failure, MANAGERS, PRINT_OPERATORS, UUID } from './food-core.mjs'
import { printJobPayload } from './food-print.mjs'

export function foodSnapshot(db,user,companyId) {
  const scope=foodAccess(db,user,companyId,['owner','manager','waiter','cashier'])
  if (scope.error) return scope
  const categories=db.prepare('SELECT id,name FROM food_categories WHERE company_id=? ORDER BY sort_order,id LIMIT 100').all(companyId)
  // Each device gets an availability hint. The authoritative stock check
  // still runs inside the order transaction, especially after offline replay.
  const products=db.prepare(
    "SELECT p.id,p.category_id AS categoryId,p.name,p.price_cents AS priceCents,p.active,"+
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
  const orders=db.prepare("SELECT o.id,o.check_id AS checkId,o.channel,o.customer_name AS customerName,o.delivery_address AS deliveryAddress,o.status,o.total_cents AS totalCents,o.assigned_courier AS courierId,o.created_at AS createdAt,o.updated_at AS updatedAt,t.number AS tableNumber FROM food_orders o LEFT JOIN food_checks ch ON ch.company_id=o.company_id AND ch.id=o.check_id LEFT JOIN food_tables t ON t.company_id=ch.company_id AND t.id=ch.table_id WHERE o.company_id=? AND (?=0 OR o.channel='table') ORDER BY o.created_at DESC,o.id DESC LIMIT 100")
    .all(companyId,scope.tenant.role==='waiter'?1:0)
  const canManage=MANAGERS.includes(scope.tenant.role)
  const canPrint=PRINT_OPERATORS.includes(scope.tenant.role)
  const printJobs=canPrint ? db.prepare("SELECT j.id,j.order_id AS orderId,j.status,j.attempts,j.created_at AS createdAt,j.lease_until AS leaseUntil,j.last_error AS lastError,o.customer_name AS customerName,o.channel FROM food_print_jobs j JOIN food_orders o ON o.company_id=j.company_id AND o.id=j.order_id WHERE j.company_id=? ORDER BY (j.status='queued') DESC,j.created_at DESC LIMIT 100")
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
    pendingPrints:canPrint ? db.prepare("SELECT COUNT(*) AS count FROM food_print_jobs WHERE company_id=? AND status IN ('queued','claimed','failed','uncertain')")
      .get(companyId).count : null
  }
  return {snapshot:{companyId,role:scope.tenant.role,canWrite:subscription.canWrite,
    licenseStatus:subscription.status,summary,categories,products,tables,checks,orders,printJobs,couriers,printer}}
}

export function assignedFoodDeliveries(db,user,companyId) {
  const scope=foodAccess(db,user,companyId,['courier'])
  if (scope.error) return scope
  const deliveries=db.prepare("SELECT id,customer_name AS customerName,delivery_address AS deliveryAddress,status,total_cents AS totalCents,created_at AS createdAt,updated_at AS updatedAt FROM food_orders WHERE company_id=? AND assigned_courier=? AND channel='delivery' ORDER BY created_at DESC LIMIT 60")
    .all(companyId,user.id)
  return {deliveries,canWrite:accessForCompany(db,companyId).canWrite}
}

export function recentFoodEvents(db,user,companyId) {
  const scope=foodAccess(db,user,companyId,MANAGERS)
  if (scope.error) return scope
  const events=db.prepare("SELECT e.id,e.event,e.entity_id AS entityId,e.created_at AS createdAt,u.email AS actorEmail,e.details_json AS detailsJson FROM food_events e JOIN users u ON u.id=e.actor_id WHERE e.company_id=? ORDER BY e.created_at DESC,e.id DESC LIMIT 100")
    .all(companyId).map(({detailsJson,...event})=>({...event,details:JSON.parse(detailsJson||'{}')}))
  return {events}
}

export function readFoodPrintPayload(db,user,companyId,jobId) {
  const scope=foodAccess(db,user,companyId,PRINT_OPERATORS)
  if (scope.error) return scope
  if (!UUID.test(jobId)) return failure('PRINT_JOB_NOT_FOUND',404)
  const result=printJobPayload(db,companyId,jobId)
  return result ? result : failure('PRINT_JOB_NOT_FOUND',404)
}
