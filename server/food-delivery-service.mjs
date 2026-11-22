import { randomUUID } from 'node:crypto'
import { cleanText, failure, foodEvent, foodWrite, isBody, MANAGERS, positiveInt, UUID } from './food-core.mjs'

export function foodDeliveryZones(db,companyId) {
  return db.prepare('SELECT id,name,fee_cents AS feeCents,eta_minutes AS etaMinutes,active FROM food_delivery_zones WHERE company_id=? ORDER BY active DESC,name,id').all(companyId)
}

export function saveFoodDeliveryZone(db,actor,companyId,body) {
  if(!isBody(body,['idempotencyKey','id','name','feeCents','etaMinutes','active'],
    ['idempotencyKey','name','feeCents','etaMinutes','active']) ||
    (body.id!==undefined&&!UUID.test(body.id))||!cleanText(body.name,60,2)||!Number.isSafeInteger(body.feeCents)||body.feeCents<0||body.feeCents>100000||
    !positiveInt(body.etaMinutes,300)||typeof body.active!=='boolean')return failure('INVALID_DELIVERY_ZONE')
  return foodWrite(db,actor,companyId,MANAGERS,'delivery.zone.save',body,({companyId,actorId,now})=>{
    const name=cleanText(body.name,60,2)
    const nameKey=name.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR')
    const named=db.prepare('SELECT id FROM food_delivery_zones WHERE company_id=? AND name_key=?').get(companyId,nameKey)
    const existing=body.id ? db.prepare('SELECT id FROM food_delivery_zones WHERE company_id=? AND id=?').get(companyId,body.id) : null
    if(body.id&&!existing)return failure('DELIVERY_ZONE_UNAVAILABLE',404)
    if(named&&named.id!==existing?.id)return failure('DELIVERY_ZONE_EXISTS',409)
    if(!existing&&db.prepare('SELECT COUNT(*) AS n FROM food_delivery_zones WHERE company_id=?').get(companyId).n>=100)
      return failure('DELIVERY_ZONE_LIMIT',409)
    const id=existing?.id??randomUUID()
    db.prepare(`INSERT INTO food_delivery_zones(company_id,id,name,name_key,fee_cents,eta_minutes,active) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(company_id,id) DO UPDATE SET name=excluded.name,name_key=excluded.name_key,fee_cents=excluded.fee_cents,
        eta_minutes=excluded.eta_minutes,active=excluded.active`)
      .run(companyId,id,name,nameKey,body.feeCents,body.etaMinutes,Number(body.active))
    foodEvent(db,companyId,actorId,'delivery.zone_saved',id,{name,feeCents:body.feeCents,etaMinutes:body.etaMinutes,active:body.active},now)
    return {zone:{id,name,feeCents:body.feeCents,etaMinutes:body.etaMinutes,active:body.active}}
  })
}

export function quoteFoodDelivery(db,companyId,zoneId) {
  if(zoneId===undefined){
    return db.prepare('SELECT 1 FROM food_delivery_zones WHERE company_id=? AND active=1 LIMIT 1').get(companyId)
      ? failure('DELIVERY_ZONE_REQUIRED',409) : {name:null,feeCents:0,etaMinutes:null}
  }
  return db.prepare('SELECT name,fee_cents AS feeCents,eta_minutes AS etaMinutes FROM food_delivery_zones WHERE company_id=? AND id=? AND active=1')
    .get(companyId,zoneId)??failure('DELIVERY_ZONE_UNAVAILABLE',409)
}

export function reportFoodDeliveryFailure(db,actor,companyId,id,body) {
  if(!UUID.test(id)||!isBody(body,['idempotencyKey','reason'],['idempotencyKey','reason'])||!cleanText(body.reason,160,4))
    return failure('INVALID_DELIVERY_FAILURE')
  return foodWrite(db,actor,companyId,['courier'],'delivery.fail:'+id,body,({companyId,actorId,now})=>{
    const row=db.prepare("SELECT assigned_courier,status,delivery_failed_at FROM food_orders WHERE company_id=? AND id=? AND channel='delivery'").get(companyId,id)
    if(!row||row.assigned_courier!==actorId)return failure('DELIVERY_NOT_FOUND',404)
    if(row.status!=='dispatched'||row.delivery_failed_at!==null)return failure('DELIVERY_NOT_DISPATCHED',409)
    const reason=cleanText(body.reason,160,4)
    db.prepare('UPDATE food_orders SET delivery_failure=?,delivery_failed_at=?,updated_at=? WHERE company_id=? AND id=?')
      .run(reason,now,now,companyId,id)
    foodEvent(db,companyId,actorId,'delivery.failed',id,{reason},now)
    return {delivery:{id,status:'failed'}}
  })
}

export function confirmFoodDeliveryReturn(db,actor,companyId,id,body) {
  if(!UUID.test(id)||!isBody(body,['idempotencyKey','confirmed'],['idempotencyKey','confirmed'])||body.confirmed!==true)
    return failure('INVALID_DELIVERY_RETURN')
  return foodWrite(db,actor,companyId,MANAGERS,'delivery.return:'+id,body,({companyId,actorId,now})=>{
    const row=db.prepare("SELECT delivery_failed_at,delivery_returned_at FROM food_orders WHERE company_id=? AND id=? AND channel='delivery'").get(companyId,id)
    if(!row)return failure('DELIVERY_NOT_FOUND',404)
    if(row.delivery_failed_at===null||row.delivery_returned_at!==null)return failure('DELIVERY_RETURN_NOT_PENDING',409)
    db.prepare('UPDATE food_orders SET delivery_returned_at=?,updated_at=? WHERE company_id=? AND id=?').run(now,now,companyId,id)
    foodEvent(db,companyId,actorId,'delivery.returned',id,{stockRestored:false},now)
    return {delivery:{id,status:'returned'}}
  })
}
