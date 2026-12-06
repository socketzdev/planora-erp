import { randomUUID } from 'node:crypto'
import { cleanText, failure, foodAccess, foodEvent, foodWrite, isBody, positiveInt, MANAGERS, SERVICE, UUID } from './food-core.mjs'

const CHECK_READERS=[...SERVICE,'cashier']
const CASHIERS=['owner','manager','cashier']

function readCheck(db,companyId,id) {
  return db.prepare(`
    SELECT c.id,c.table_id AS tableId,t.number AS tableNumber,c.guest_name AS guestName,
           c.opened_at AS openedAt,c.status
    FROM food_checks c JOIN food_tables t ON t.company_id=c.company_id AND t.id=c.table_id
    WHERE c.company_id=? AND c.id=?
  `).get(companyId,id)
}

export function readCheckShares(db,companyId,checkId) {
  return db.prepare(`
    SELECT s.id,s.label,s.amount_cents AS amountCents,s.items_json AS itemsJson,
      s.amount_cents-COALESCE((SELECT SUM(p.amount_cents) FROM food_payments p
        WHERE p.company_id=s.company_id AND p.share_id=s.id AND p.voided_at IS NULL),0) AS remainingCents
    FROM food_check_shares s WHERE s.company_id=? AND s.check_id=? AND s.active=1
    ORDER BY s.rowid
  `).all(companyId,checkId).map(({itemsJson,...row})=>({...row,items:JSON.parse(itemsJson)}))
}

export function checkChangeBlock(db,companyId,checkId) {
  if (db.prepare('SELECT 1 FROM food_payments WHERE company_id=? AND check_id=? AND voided_at IS NULL').get(companyId,checkId))
    return 'CHECK_HAS_PAYMENTS'
  if (db.prepare('SELECT 1 FROM food_check_shares WHERE company_id=? AND check_id=? AND active=1').get(companyId,checkId))
    return 'CHECK_HAS_SHARES'
  return null
}

function checkItems(db,companyId,checkId,limit=-1) {
  return db.prepare(`
    SELECT i.order_id AS orderId,i.position,i.name,i.quantity,i.note,
      i.unit_price_cents AS unitPriceCents,i.print_station AS station
    FROM food_order_items i JOIN food_orders o ON o.company_id=i.company_id AND o.id=i.order_id
    WHERE o.company_id=? AND o.check_id=? AND o.status!='cancelled'
    ORDER BY o.created_at,o.id,i.position LIMIT ?
  `).all(companyId,checkId,limit)
}

export function readFoodSplitOptions(db,user,companyId,id) {
  const access=foodAccess(db,user,companyId,CASHIERS)
  if(access.error)return access
  if(!UUID.test(id)||!readCheck(db,companyId,id))return failure('CHECK_NOT_FOUND',404)
  const rows=checkItems(db,companyId,id,251)
  return {items:rows.slice(0,250),hasMore:rows.length>250}
}

export function readFoodCheckHistory(db,user,companyId,id,rawPage=1) {
  const access=foodAccess(db,user,companyId,CHECK_READERS)
  if(access.error)return access
  if(!UUID.test(id))return failure('CHECK_NOT_FOUND',404)
  if(!/^[1-9]\d{0,6}$/.test(String(rawPage)))return failure('INVALID_FOOD_PAGE')
  const check=readCheck(db,companyId,id)
  if(!check)return failure('CHECK_NOT_FOUND',404)
  const page=Number(rawPage), limit=20
  const rows=db.prepare(`
    SELECT id,status,total_cents AS totalCents,created_at AS createdAt
    FROM food_orders WHERE company_id=? AND check_id=?
    ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?
  `).all(companyId,id,limit+1,(page-1)*limit)
  const items=db.prepare(`
    SELECT position,name,quantity,note,unit_price_cents AS unitPriceCents,print_station AS station
    FROM food_order_items WHERE company_id=? AND order_id=? ORDER BY position
  `)
  const totalCents=db.prepare("SELECT COALESCE(SUM(total_cents),0) AS value FROM food_orders WHERE company_id=? AND check_id=? AND status!='cancelled'").get(companyId,id).value
  return {check,orders:rows.slice(0,limit).map(order=>({...order,items:items.all(companyId,order.id)})),
    page,hasMore:rows.length>limit,totalCents}
}

// This is an authoritative, read-only close preview for owner and manager.
// Never derive payment completion from paginated orders in the browser.
export function readFoodClosePreview(db,user,companyId,checkId) {
  const access=foodAccess(db,user,companyId,MANAGERS)
  if(access.error)return access
  if(!UUID.test(checkId))return failure('CHECK_NOT_FOUND',404)
  const check=readCheck(db,companyId,checkId)
  if(!check)return failure('CHECK_NOT_FOUND',404)
  const orders=db.prepare(`
    SELECT COUNT(*) AS orderCount,
      COALESCE(SUM(CASE WHEN status!='cancelled' THEN total_cents ELSE 0 END),0) AS totalCents,
      COALESCE(SUM(CASE WHEN status NOT IN ('ready','cancelled') THEN 1 ELSE 0 END),0) AS pendingOrders
    FROM food_orders WHERE company_id=? AND check_id=?
  `).get(companyId,checkId)
  const paidCents=db.prepare(`
    SELECT COALESCE(SUM(amount_cents),0) AS paidCents
    FROM food_payments WHERE company_id=? AND check_id=? AND voided_at IS NULL
  `).get(companyId,checkId).paidCents
  const remainingCents=orders.totalCents-paidCents
  return {preview:{checkId,status:check.status,tableNumber:check.tableNumber,
    guestName:check.guestName,orderCount:orders.orderCount,
    pendingOrders:orders.pendingOrders,totalCents:orders.totalCents,
    paidCents,remainingCents,
    canClose:check.status==='open'&&orders.pendingOrders===0&&remainingCents===0}}
}

export function moveFoodCheck(db,actor,companyId,id,body) {
  if(!UUID.test(id)||!isBody(body,['idempotencyKey','tableId'],['idempotencyKey','tableId'])||!UUID.test(body.tableId))
    return failure('INVALID_CHECK_MOVE')
  return foodWrite(db,actor,companyId,SERVICE,'check.move:'+id,body,({companyId,actorId,now})=>{
    const check=readCheck(db,companyId,id)
    if(!check||check.status!=='open')return failure('CHECK_NOT_OPEN',409)
    if(check.tableId===body.tableId)return {check}
    if(!db.prepare('SELECT 1 FROM food_tables WHERE company_id=? AND id=?').get(companyId,body.tableId))
      return failure('TABLE_NOT_FOUND',404)
    if(db.prepare("SELECT 1 FROM food_checks WHERE company_id=? AND table_id=? AND status='open'").get(companyId,body.tableId))
      return failure('TABLE_OCCUPIED',409)
    if(db.prepare(`SELECT 1 FROM food_print_jobs j JOIN food_orders o ON o.company_id=j.company_id AND o.id=j.order_id
      WHERE j.company_id=? AND o.check_id=? AND j.status='claimed' AND j.started_at IS NOT NULL`).get(companyId,id))
      return failure('CHECK_PRINTING',409)
    db.prepare('UPDATE food_checks SET table_id=? WHERE company_id=? AND id=?').run(body.tableId,companyId,id)
    const moved=readCheck(db,companyId,id)
    foodEvent(db,companyId,actorId,'check.moved',id,{fromTable:check.tableNumber,toTable:moved.tableNumber},now)
    return {check:moved}
  })
}

export function moveFoodOrder(db,actor,companyId,id,body) {
  if(!UUID.test(id)||!isBody(body,['idempotencyKey','checkId'],['idempotencyKey','checkId'])||!UUID.test(body.checkId))
    return failure('INVALID_CHECK_MOVE')
  return foodWrite(db,actor,companyId,SERVICE,'order.move:'+id,body,({companyId,actorId,now})=>{
    const order=db.prepare("SELECT check_id,status FROM food_orders WHERE company_id=? AND id=? AND channel='table'").get(companyId,id)
    if(!order||order.status==='cancelled')return failure('ORDER_NOT_FOUND',404)
    const from=readCheck(db,companyId,order.check_id),to=readCheck(db,companyId,body.checkId)
    if(from?.status!=='open'||to?.status!=='open')return failure('CHECK_NOT_OPEN',409)
    if(from.id===to.id)return {checkId:to.id}
    const blocked=checkChangeBlock(db,companyId,from.id)??checkChangeBlock(db,companyId,to.id)
    if(blocked)return failure(blocked,409)
    // A printed or uncertain ticket still identifies the original table.
    // Prevent silently reassigning that order to another customer's check.
    if(db.prepare(`SELECT 1 FROM food_print_jobs WHERE company_id=? AND order_id=?
      AND (attempts>0 OR started_at IS NOT NULL OR status IN ('confirmed','uncertain'))`).get(companyId,id))
      return failure('CHECK_PRINTING',409)
    db.prepare('UPDATE food_orders SET check_id=?,customer_name=?,updated_at=? WHERE company_id=? AND id=?')
      .run(to.id,to.guestName,now,companyId,id)
    foodEvent(db,companyId,actorId,'order.moved_between_checks',id,
      {fromCheck:from.id,toCheck:to.id,fromTable:from.tableNumber,toTable:to.tableNumber},now)
    return {checkId:to.id}
  })
}

function allocateItems(lines,people) {
  const byKey=new Map(lines.map(line=>[line.orderId+':'+line.position,line]))
  const assigned=new Map()
  const shares=[]
  for(const person of people){
    if(!Array.isArray(person.items)||person.items.length===0||person.items.length>250)return null
    let amount=0
    const items=[]
    for(const item of person.items){
      if(!isBody(item,['orderId','position','quantity'],['orderId','position','quantity']))return null
      if(!UUID.test(item.orderId)||!positiveInt(item.position,30))return null
      const key=item.orderId+':'+item.position
      const line=byKey.get(key)
      if(!line||item.position!==line.position||!positiveInt(item.quantity,99))return null
      const used=(assigned.get(key)??0)+item.quantity
      if(used>line.quantity)return null
      assigned.set(key,used)
      amount+=item.quantity*line.unitPriceCents
      items.push({orderId:line.orderId,position:line.position,name:line.name,quantity:item.quantity})
    }
    shares.push({label:cleanText(person.label,40),amount,items})
  }
  return [...byKey].every(([key,line])=>assigned.get(key)===line.quantity) ? shares : null
}

export function setFoodCheckShares(db,actor,companyId,id,body) {
  if(!UUID.test(id) ||
     !isBody(body,['idempotencyKey','mode','people'],['idempotencyKey','mode']) ||
     !['equal','items','clear'].includes(body.mode) ||
     (body.mode==='clear' ? body.people!==undefined :
       !Array.isArray(body.people)||body.people.length<2||body.people.length>12||
       body.people.some(person=>!isBody(person,['label','items'],['label'])||
         !cleanText(person.label,40)||(body.mode==='equal'&&person.items!==undefined))))
    return failure('INVALID_CHECK_SPLIT')
  return foodWrite(db,actor,companyId,CASHIERS,'check.split:'+id,body,({companyId,actorId,now})=>{
    if(readCheck(db,companyId,id)?.status!=='open')return failure('CHECK_NOT_OPEN',409)
    if(checkChangeBlock(db,companyId,id)==='CHECK_HAS_PAYMENTS')return failure('CHECK_HAS_PAYMENTS',409)
    let shares=[]
    if(body.mode!=='clear'){
      const lines=checkItems(db,companyId,id)
      const total=lines.reduce((sum,line)=>sum+line.unitPriceCents*line.quantity,0)
      if(!positiveInt(total,100000000)||total<body.people.length)return failure('INVALID_CHECK_SPLIT',409)
      const perPerson=Math.floor(total/body.people.length)
      shares=body.mode==='items'?allocateItems(lines,body.people):body.people.map((person,index)=>({
        label:cleanText(person.label,40),amount:perPerson+Number(index<total%body.people.length),items:[],
      }))
      if(!shares)return failure('INVALID_CHECK_SPLIT',409)
    }
    db.prepare('UPDATE food_check_shares SET active=0 WHERE company_id=? AND check_id=? AND active=1').run(companyId,id)
    const insert=db.prepare('INSERT INTO food_check_shares(company_id,check_id,id,label,amount_cents,items_json) VALUES(?,?,?,?,?,?)')
    for(const share of shares)insert.run(companyId,id,randomUUID(),share.label,share.amount,JSON.stringify(share.items))
    foodEvent(db,companyId,actorId,'check.split_'+(body.mode==='clear'?'cleared':'configured'),id,{mode:body.mode,shares:shares.length},now)
    return {shares:readCheckShares(db,companyId,id)}
  })
}
