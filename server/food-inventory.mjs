import { randomUUID } from 'node:crypto'
import { cleanText, failure, foodAccess, foodEvent, foodWrite, isBody, MANAGERS, UUID } from './food-core.mjs'

const MAX_ADJUSTMENT=1000000000
const VALID_UNITS=new Set(['g','ml','un'])
const VALID_REASONS=new Set(['purchase','correction','waste'])

function integer(value,min,max) {
  return Number.isSafeInteger(value) && value>=min && value<=max
}

export function createStockItem(db,actor,companyId,body) {
  if (!isBody(body,['idempotencyKey','name','unit','minimumQuantity'],
       ['idempotencyKey','name','unit','minimumQuantity']) ||
      !cleanText(body.name,80,2) || !VALID_UNITS.has(body.unit) ||
      !integer(body.minimumQuantity,0,MAX_ADJUSTMENT)) return failure('INVALID_STOCK_ITEM')
  return foodWrite(db,actor,companyId,MANAGERS,'inventory.item.create',body,({companyId,actorId,now})=>{
    const name=cleanText(body.name,80,2)
    if(db.prepare('SELECT 1 FROM food_stock_items WHERE company_id=? AND name=? COLLATE NOCASE')
       .get(companyId,name))return failure('STOCK_ITEM_EXISTS',409)
    const id=randomUUID()
    db.prepare('INSERT INTO food_stock_items(company_id,id,name,unit,quantity,minimum_quantity,created_at,updated_at) VALUES(?,?,?,?,0,?,?,?)')
      .run(companyId,id,name,body.unit,body.minimumQuantity,now,now)
    foodEvent(db,companyId,actorId,'inventory.item_created',id,{name,unit:body.unit},now)
    return {item:{id,name,unit:body.unit,quantity:0,minimumQuantity:body.minimumQuantity,active:true}}
  })
}

export function adjustStock(db,actor,companyId,itemId,body) {
  if(!UUID.test(itemId) ||
    !isBody(body,['idempotencyKey','delta','reason','note'],['idempotencyKey','delta','reason','note']) ||
    !integer(body.delta,-MAX_ADJUSTMENT,MAX_ADJUSTMENT) || body.delta===0 ||
    !VALID_REASONS.has(body.reason) || !cleanText(body.note,160,4))
    return failure('INVALID_STOCK_ADJUSTMENT')
  return foodWrite(db,actor,companyId,MANAGERS,'inventory.adjust:'+itemId,body,({companyId,actorId,now})=>{
    const item=db.prepare('SELECT * FROM food_stock_items WHERE company_id=? AND id=?')
      .get(companyId,itemId)
    if(!item)return failure('STOCK_ITEM_NOT_FOUND',404)
    const updated=item.quantity+body.delta
    if(!integer(updated,0,MAX_ADJUSTMENT))return failure(body.delta<0?'INSUFFICIENT_STOCK':'STOCK_LIMIT_REACHED',409)
    db.prepare('UPDATE food_stock_items SET quantity=?,updated_at=? WHERE company_id=? AND id=?')
      .run(updated,now,companyId,itemId)
    const movementId=randomUUID()
    db.prepare('INSERT INTO food_stock_movements(company_id,id,stock_item_id,delta,reason,order_id,actor_id,note,created_at) VALUES(?,?,?,?,?,NULL,?,?,?)')
      .run(companyId,movementId,itemId,body.delta,body.reason,actorId,cleanText(body.note,160,4),now)
    foodEvent(db,companyId,actorId,'inventory.adjusted',itemId,
      {movementId,delta:body.delta,reason:body.reason,quantity:updated},now)
    return {item:{id:itemId,quantity:updated,unit:item.unit,minimumQuantity:item.minimum_quantity},
      movement:{id:movementId,delta:body.delta,reason:body.reason}}
  })
}

// quantityPerUnit=0 explicitly unlinks the ingredient. Existing order
// snapshots are untouched, so refunds/restoration use original consumption.
export function setProductIngredient(db,actor,companyId,productId,body) {
  if(!UUID.test(productId) ||
    !isBody(body,['idempotencyKey','stockItemId','quantityPerUnit'],
      ['idempotencyKey','stockItemId','quantityPerUnit']) ||
    !UUID.test(body.stockItemId) ||
    !integer(body.quantityPerUnit,0,100000000))
    return failure('INVALID_PRODUCT_RECIPE')
  return foodWrite(db,actor,companyId,MANAGERS,'inventory.recipe:'+productId,body,
    ({companyId,actorId,now})=>{
      if(!db.prepare('SELECT 1 FROM food_products WHERE company_id=? AND id=?')
        .get(companyId,productId))return failure('PRODUCT_NOT_FOUND',404)
      const item=db.prepare('SELECT id,name,unit FROM food_stock_items WHERE company_id=? AND id=?')
        .get(companyId,body.stockItemId)
      if(!item)return failure('STOCK_ITEM_NOT_FOUND',404)
      if(body.quantityPerUnit===0){
        db.prepare('DELETE FROM food_product_ingredients WHERE company_id=? AND product_id=? AND stock_item_id=?')
          .run(companyId,productId,body.stockItemId)
      }else{
        db.prepare('INSERT INTO food_product_ingredients(company_id,product_id,stock_item_id,quantity_per_unit,created_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(company_id,product_id,stock_item_id) DO UPDATE SET quantity_per_unit=excluded.quantity_per_unit,updated_at=excluded.updated_at')
          .run(companyId,productId,body.stockItemId,body.quantityPerUnit,now,now)
      }
      foodEvent(db,companyId,actorId,'inventory.recipe_updated',productId,
        {stockItemId:body.stockItemId,quantityPerUnit:body.quantityPerUnit},now)
      return {recipe:{productId,stockItemId:item.id,stockName:item.name,unit:item.unit,quantityPerUnit:body.quantityPerUnit}}
    })
}

// Must be called inside the same BEGIN IMMEDIATE order transaction.
export function stockPlanForOrder(db,companyId,orderItems) {
  const requirements=new Map()
  const query=db.prepare('SELECT i.stock_item_id AS itemId,i.quantity_per_unit AS perUnit,s.name,s.quantity AS available,s.unit,s.active FROM food_product_ingredients i JOIN food_stock_items s ON s.company_id=i.company_id AND s.id=i.stock_item_id WHERE i.company_id=? AND i.product_id=?')
  for(const line of orderItems){
    const rows=query.all(companyId,line.productId)
    for(const row of rows) {
      const qty=row.perUnit*line.quantity
      const next=(requirements.get(row.itemId)?.quantity??0)+qty
      if(!Number.isSafeInteger(next)||next>MAX_ADJUSTMENT)return failure('STOCK_LIMIT_REACHED',409)
      requirements.set(row.itemId,{id:row.itemId,name:row.name,quantity:next,available:row.available,active:row.active})
    }
  }
  for(const item of requirements.values()) {
    if(item.active!==1||item.available<item.quantity)
      return failure('INSUFFICIENT_STOCK',409)
  }
  return {requirements:[...requirements.values()]}
}

// The order and all ledger changes share one transaction. A failed guarded
// stock decrement MUST throw, not return an error after partial writes.
export function consumeOrderStock(db,companyId,orderId,actorId,now,plan) {
  const update=db.prepare('UPDATE food_stock_items SET quantity=quantity-?,updated_at=? WHERE company_id=? AND id=? AND quantity>=?')
  const snapshot=db.prepare('INSERT INTO food_order_consumptions(company_id,order_id,stock_item_id,quantity) VALUES(?,?,?,?)')
  const movement=db.prepare("INSERT INTO food_stock_movements(company_id,id,stock_item_id,delta,reason,order_id,actor_id,note,created_at) VALUES(?,?,?,?,'sale',?,?,NULL,?)")
  for(const req of plan.requirements){
    const result=update.run(req.quantity,now,companyId,req.id,req.quantity)
    if(result.changes!==1) throw new Error('Food stock invariant changed inside order transaction')
    snapshot.run(companyId,orderId,req.id,req.quantity)
    movement.run(companyId,randomUUID(),req.id,-req.quantity,orderId,actorId,now)
  }
}

export function restoreOrderStock(db,companyId,orderId,actorId,now) {
  const consumed=db.prepare('SELECT stock_item_id AS itemId,quantity FROM food_order_consumptions WHERE company_id=? AND order_id=?')
    .all(companyId,orderId)
  const update=db.prepare('UPDATE food_stock_items SET quantity=quantity+?,updated_at=? WHERE company_id=? AND id=?')
  const movement=db.prepare("INSERT INTO food_stock_movements(company_id,id,stock_item_id,delta,reason,order_id,actor_id,note,created_at) VALUES(?,?,?,?,'cancel_return',?,?,NULL,?)")
  for(const item of consumed){
    if(update.run(item.quantity,now,companyId,item.itemId).changes!==1)
      throw new Error('Food stock restoration invariant violated')
    movement.run(companyId,randomUUID(),item.itemId,item.quantity,orderId,actorId,now)
  }
}

export function readFoodInventory(db,user,companyId) {
  const scope=foodAccess(db,user,companyId,MANAGERS)
  if(scope.error)return scope
  const items=db.prepare('SELECT id,name,unit,quantity,minimum_quantity AS minimumQuantity,active,updated_at AS updatedAt FROM food_stock_items WHERE company_id=? ORDER BY name,id LIMIT 300')
    .all(companyId)
  const recipes=db.prepare('SELECT product_id AS productId,stock_item_id AS stockItemId,quantity_per_unit AS quantityPerUnit FROM food_product_ingredients WHERE company_id=? ORDER BY product_id,stock_item_id LIMIT 1000')
    .all(companyId)
  const movements=db.prepare('SELECT m.id,m.stock_item_id AS stockItemId,s.name AS stockName,m.delta,m.reason,m.order_id AS orderId,m.note,m.created_at AS createdAt,u.email AS actorEmail FROM food_stock_movements m JOIN food_stock_items s ON s.company_id=m.company_id AND s.id=m.stock_item_id JOIN users u ON u.id=m.actor_id WHERE m.company_id=? ORDER BY m.created_at DESC,m.id DESC LIMIT 100')
    .all(companyId)
  // Totals use the complete tenant dataset, not the paginated detail list.
  const low=db.prepare('SELECT COUNT(*) AS count FROM food_stock_items WHERE company_id=? AND active=1 AND quantity<=minimum_quantity')
    .get(companyId).count
  const tracked=db.prepare('SELECT COUNT(DISTINCT product_id) AS count FROM food_product_ingredients WHERE company_id=?')
    .get(companyId).count
  const consumption=db.prepare(`
    SELECT stock_item_id AS stockItemId, -SUM(delta) AS quantity
    FROM food_stock_movements WHERE company_id=? AND created_at>=? AND reason IN ('sale','cancel_return')
    GROUP BY stock_item_id
  `).all(companyId,Date.now()-7*86400000)
  const sales=new Map(consumption.map(row=>[row.stockItemId,row.quantity]))
  return {inventory:{companyId,items:items.map(item=>({...item,salesConsumption7d:sales.get(item.id)??0})),recipes,movements,
    lowCount:low,trackedProducts:tracked}}
}
