import { foodAccess, failure, MANAGERS } from './food-core.mjs'
import { readFoodExpenses } from './food-expenses.mjs'

// Rolling windows, not accounting days. Orders are not evidence of profit.
// Paid means manually recorded by operators, never bank/acquirer verification.
export function readFoodReport(db,user,companyId,periodDays=7,now=Date.now()) {
  const scope=foodAccess(db,user,companyId,MANAGERS)
  if(scope.error)return scope
  if (![7,30].includes(periodDays)) return failure('INVALID_REPORT_PERIOD')
  const since=now-periodDays*86400000

  const orders=db.prepare(
    "SELECT COUNT(CASE WHEN status!='cancelled' THEN 1 END) AS accepted, "+
    "COUNT(CASE WHEN status='cancelled' THEN 1 END) AS cancelled, "+
    "COALESCE(SUM(CASE WHEN status!='cancelled' THEN total_cents ELSE 0 END),0) AS totalCents, "+
    "COUNT(CASE WHEN status!='cancelled' AND channel='table' THEN 1 END) AS tableOrders, "+
    "COUNT(CASE WHEN status!='cancelled' AND channel='delivery' THEN 1 END) AS deliveryOrders "+
    "FROM food_orders WHERE company_id=? AND created_at>=? AND created_at<=?"
  ).get(companyId,since,now)
  const paymentRows=db.prepare(
    "SELECT method,COUNT(*) AS count,COALESCE(SUM(amount_cents),0) AS cents "+
    "FROM food_payments WHERE company_id=? AND recorded_at>=? AND recorded_at<=? "+
    "AND voided_at IS NULL GROUP BY method"
  ).all(companyId,since,now)
  const byMethod={cash:0,pix:0,card:0}
  for(const row of paymentRows)byMethod[row.method]=row.cents
  const totalCents=Object.values(byMethod).reduce((sum,value)=>sum+value,0)
  const popularItems=db.prepare(
    "SELECT oi.product_id AS productId,MIN(oi.name) AS name, "+
    "COALESCE(SUM(oi.quantity),0) AS quantity, "+
    "COALESCE(SUM(oi.quantity*oi.unit_price_cents),0) AS orderValueCents "+
    "FROM food_order_items oi JOIN food_orders o ON o.company_id=oi.company_id AND o.id=oi.order_id "+
    "WHERE oi.company_id=? AND o.created_at>=? AND o.created_at<=? AND o.status!='cancelled' "+
    "GROUP BY oi.product_id ORDER BY quantity DESC,oi.product_id ASC LIMIT 8"
  ).all(companyId,since,now)
  const low=db.prepare("SELECT COUNT(*) AS total FROM food_stock_items WHERE company_id=? AND active=1 AND quantity<=minimum_quantity").get(companyId)
  const tracked=db.prepare("SELECT COUNT(DISTINCT product_id) AS total FROM food_product_ingredients WHERE company_id=?").get(companyId)
  const stockItems=db.prepare("SELECT COUNT(*) AS total FROM food_stock_items WHERE company_id=? AND active=1").get(companyId)
  const expenses=readFoodExpenses(db,user,companyId,periodDays,now).expenses
  const pendingPrint=db.prepare("SELECT COUNT(*) AS total FROM food_print_jobs WHERE company_id=? AND status IN ('queued','claimed','failed','uncertain') AND COALESCE(last_error,'')!='ORDER_CANCELLED'").get(companyId)
  return {report:{
    companyId,periodDays,windowStart:since,windowEnd:now,
    orders:{accepted:orders.accepted,cancelled:orders.cancelled,totalCents:orders.totalCents,
      tableOrders:orders.tableOrders,deliveryOrders:orders.deliveryOrders},
    payments:{totalCents,byMethod,verification:'manual_operator_attestation',
      disclaimer:'Valores informados pelos operadores no período; não são receitas bancárias verificadas e podem corresponder a pedidos antigos.'},
    popularItems,expenses,
    stock:{lowCount:low.total,trackedProducts:tracked.total,items:stockItems.total},
    operations:{pendingPrintJobs:pendingPrint.total},
  }}
}
