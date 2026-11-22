// A real, read-only Food workspace inspection for authorized Superadmins.
// The caller MUST authorize the admin session. Never create tenant sessions.
import { validCompanyId } from './tenancy.mjs'

export function adminFoodPanel(db, companyId, now=Date.now()) {
  if(!validCompanyId(companyId))return null
  const company=db.prepare('SELECT id,name,platform,status,setup_status AS setupStatus FROM companies WHERE id=?').get(companyId)
  if(!company)return null
  const ready=company.setupStatus==='ready' && Boolean(
    db.prepare('SELECT 1 FROM food_workspaces WHERE company_id=?').get(companyId)
  )
  const base={companyId:company.id,companyName:company.name,platform:company.platform,
    companyStatus:company.status,mode:'admin_read_only',
    status:ready?'ready':'needs_setup',capturedAt:now}
  const blank={totalTables:0,occupiedTables:0,openChecks:0,ordersLast24h:0,
    pendingOrders:0,pendingPrints:0,lowStock:0,totalProducts:0}
  if(!ready)return {...base,summary:blank,tables:[],orders:[],products:[],
    stock:[],printJobs:[],cash:{shiftOpen:false,openingCashCents:null,openedAt:null}}

  const tables=db.prepare(
    "SELECT t.number,t.label,ch.guest_name AS guestName,ch.opened_at AS openedAt,"+
    " CASE WHEN ch.id IS NULL THEN 0 ELSE 1 END AS occupied"+
    " FROM food_tables t LEFT JOIN food_checks ch ON ch.company_id=t.company_id"+
    " AND ch.table_id=t.id AND ch.status='open' WHERE t.company_id=?"+
    " ORDER BY t.number LIMIT 200"
  ).all(companyId)

  // No delivery address or card/PIX reference is exposed in this inspection.
  const orders=db.prepare(
    "SELECT o.id,o.channel,o.status,o.customer_name AS customerName,"+
    " o.total_cents AS totalCents,o.created_at AS createdAt,t.number AS tableNumber"+
    " FROM food_orders o LEFT JOIN food_checks ch ON ch.company_id=o.company_id AND ch.id=o.check_id"+
    " LEFT JOIN food_tables t ON t.company_id=ch.company_id AND t.id=ch.table_id"+
    " WHERE o.company_id=?"+
    " ORDER BY (o.status IN ('confirmed','preparing','ready','dispatched')) DESC,"+
    " o.created_at DESC,o.id DESC LIMIT 80"
  ).all(companyId)

  const products=db.prepare(
    "SELECT p.name,p.price_cents AS priceCents,p.active,"+
    " CASE WHEN EXISTS(SELECT 1 FROM food_product_ingredients r WHERE r.company_id=p.company_id AND r.product_id=p.id) THEN 1 ELSE 0 END AS stockTracked,"+
    " CASE WHEN p.active=1 AND NOT EXISTS(SELECT 1 FROM food_product_ingredients r"+
    " JOIN food_stock_items s ON s.company_id=r.company_id AND s.id=r.stock_item_id"+
    " WHERE r.company_id=p.company_id AND r.product_id=p.id"+
    " AND (s.quantity<r.quantity_per_unit OR s.active=0)) THEN 1 ELSE 0 END AS available"+
    " FROM food_products p WHERE p.company_id=? ORDER BY p.name,p.id LIMIT 100"
  ).all(companyId)

  const stock=db.prepare(
    "SELECT name,unit,quantity,minimum_quantity AS minimumQuantity"+
    " FROM food_stock_items WHERE company_id=? AND active=1"+
    " ORDER BY (quantity<=minimum_quantity) DESC,name,id LIMIT 100"
  ).all(companyId)
  const printJobs=db.prepare(
    "SELECT j.id,j.status,j.station,j.attempts,j.last_error AS lastError,"+
    " j.created_at AS createdAt,o.customer_name AS customerName"+
    " FROM food_print_jobs j JOIN food_orders o ON o.company_id=j.company_id AND o.id=j.order_id"+
    " WHERE j.company_id=?"+
    " ORDER BY (j.status IN ('queued','claimed','failed','uncertain')) DESC,"+
    " j.created_at DESC,j.id DESC LIMIT 60"
  ).all(companyId)
  const shift=db.prepare(
    "SELECT opening_cash_cents AS openingCashCents,opened_at AS openedAt"+
    " FROM food_cash_shifts WHERE company_id=? AND status='open'"
  ).get(companyId)
  const summary=db.prepare(
    "SELECT"+
    " (SELECT COUNT(*) FROM food_tables WHERE company_id=?) AS totalTables,"+
    " (SELECT COUNT(*) FROM food_checks WHERE company_id=? AND status='open') AS openChecks,"+
    " (SELECT COUNT(*) FROM food_orders WHERE company_id=? AND created_at>=?) AS ordersLast24h,"+
    " (SELECT COUNT(*) FROM food_orders WHERE company_id=? AND status IN ('confirmed','preparing','ready','dispatched')) AS pendingOrders,"+
    " (SELECT COUNT(*) FROM food_print_jobs WHERE company_id=?"+
    " AND status IN ('queued','claimed','failed','uncertain')"+
    " AND COALESCE(last_error,'')!='ORDER_CANCELLED') AS pendingPrints,"+
    " (SELECT COUNT(*) FROM food_stock_items WHERE company_id=? AND active=1"+
    " AND quantity<=minimum_quantity) AS lowStock,"+
    " (SELECT COUNT(*) FROM food_products WHERE company_id=? AND active=1) AS totalProducts"
  ).get(companyId,companyId,companyId,now-86400000,companyId,companyId,companyId,companyId)
  return {...base,summary:{...summary,occupiedTables:tables.filter(t=>t.occupied===1).length},
    tables,orders,products,stock,printJobs,
    cash:{shiftOpen:Boolean(shift),openingCashCents:shift?.openingCashCents??null,openedAt:shift?.openedAt??null}}
}
