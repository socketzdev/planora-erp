import { randomUUID } from 'node:crypto'
import { cleanText, failure, foodEvent, foodWrite, isBody, MANAGERS, positiveInt, UUID } from './food-core.mjs'

const LIMIT=1000000000
const validCount=value=>Number.isSafeInteger(value)&&value>=0&&value<=LIMIT

function stockItem(db,companyId,id) {
  return db.prepare('SELECT name,quantity,unit FROM food_stock_items WHERE company_id=? AND id=? AND active=1').get(companyId,id)
}

function updateStock(db,companyId,actorId,now,id,current,next,note) {
  if(current===next)return
  db.prepare('UPDATE food_stock_items SET quantity=?,updated_at=? WHERE company_id=? AND id=?')
    .run(next,now,companyId,id)
  db.prepare(`INSERT INTO food_stock_movements(company_id,id,stock_item_id,delta,reason,actor_id,note,created_at)
    VALUES(?,?,?,?,'correction',?,?,?)`).run(companyId,randomUUID(),id,next-current,actorId,note,now)
}

export function recordFoodProduction(db,actor,companyId,body) {
  if(!isBody(body,['idempotencyKey','outputId','quantity','ingredients','note'],
    ['idempotencyKey','outputId','quantity','ingredients','note'])||!UUID.test(body.outputId)||
    !positiveInt(body.quantity,LIMIT)||!cleanText(body.note,120,4)||!Array.isArray(body.ingredients)||
    body.ingredients.length<1||body.ingredients.length>20||
    body.ingredients.some(item=>!isBody(item,['id','quantity'],['id','quantity'])||
      !UUID.test(item.id)||item.id===body.outputId||!positiveInt(item.quantity,LIMIT))||
    new Set(body.ingredients.map(item=>item.id)).size!==body.ingredients.length) return failure('INVALID_STOCK_BATCH')
  return foodWrite(db,actor,companyId,MANAGERS,'inventory.batch',body,({companyId,actorId,now})=>{
    const output=stockItem(db,companyId,body.outputId)
    if(!output)return failure('STOCK_ITEM_NOT_FOUND',404)
    const ingredients=body.ingredients.map(line=>({...line,item:stockItem(db,companyId,line.id)}))
    if(ingredients.some(line=>!line.item))return failure('STOCK_ITEM_NOT_FOUND',404)
    if(ingredients.some(line=>line.quantity>line.item.quantity))return failure('INSUFFICIENT_STOCK',409)
    const next=output.quantity+body.quantity
    if(next>LIMIT)return failure('STOCK_LIMIT_REACHED',409)
    const note='Lote de '+output.name+' · '+cleanText(body.note,120,4)
    for(const line of ingredients)
      updateStock(db,companyId,actorId,now,line.id,line.item.quantity,line.item.quantity-line.quantity,note)
    updateStock(db,companyId,actorId,now,body.outputId,output.quantity,next,note)
    const id=randomUUID()
    foodEvent(db,companyId,actorId,'inventory.production_recorded',id,{outputId:body.outputId,
      quantity:body.quantity,ingredients:body.ingredients,note},now)
    return {batch:{id,quantity:body.quantity,outputId:body.outputId}}
  })
}

export function recordFoodStockCount(db,actor,companyId,id,body) {
  if(!UUID.test(id)||!isBody(body,['idempotencyKey','expected','counted','note'],
    ['idempotencyKey','expected','counted','note'])||
    !validCount(body.expected)||!validCount(body.counted)||!cleanText(body.note,120,4))return failure('INVALID_STOCK_COUNT')
  return foodWrite(db,actor,companyId,MANAGERS,'inventory.count:'+id,body,({companyId,actorId,now})=>{
    const item=stockItem(db,companyId,id)
    if(!item)return failure('STOCK_ITEM_NOT_FOUND',404)
    if(item.quantity!==body.expected)return failure('STOCK_COUNT_STALE',409)
    const note='Contagem física · '+cleanText(body.note,120,4)
    updateStock(db,companyId,actorId,now,id,item.quantity,body.counted,note)
    const delta=body.counted-item.quantity
    foodEvent(db,companyId,actorId,'inventory.counted',id,{expected:body.expected,counted:body.counted,delta,note},now)
    return {count:{id,expected:body.expected,counted:body.counted,delta}}
  })
}
