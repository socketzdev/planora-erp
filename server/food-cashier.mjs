import { readCheckShares } from './food-check-service.mjs'
import { randomUUID } from 'node:crypto'
import { accessForCompany } from './subscriptions.mjs'
import { cleanText, failure, foodAccess, foodEvent, foodWrite, isBody, MANAGERS, positiveInt, UUID } from './food-core.mjs'

const CASHIERS = ['owner','manager','cashier']
const MAX_CENTS = 100000000
const BALANCE_CAP = 1000000000

function nonnegative(value,max=BALANCE_CAP) {
  return Number.isSafeInteger(value) && value>=0 && value<=max
}

function openShift(db,companyId) {
  return db.prepare("SELECT * FROM food_cash_shifts WHERE company_id=? AND status='open'")
    .get(companyId)
}

function actualCash(db,companyId,shift) {
  const payments=db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS cents FROM food_payments WHERE company_id=? AND shift_id=? AND method='cash' AND voided_at IS NULL")
    .get(companyId,shift.id).cents
  const movements=db.prepare("SELECT COALESCE(SUM(CASE WHEN direction='in' THEN amount_cents ELSE -amount_cents END),0) AS cents FROM food_cash_movements WHERE company_id=? AND shift_id=?")
    .get(companyId,shift.id).cents
  return shift.opening_cash_cents + payments + movements
}

function publicShift(db,companyId,shift) {
  if(!shift)return null
  const expected=shift.status==='closed' ? shift.expected_cash_cents : actualCash(db,companyId,shift)
  return {
    id:shift.id, status:shift.status, openedAt:shift.opened_at, openedBy:shift.opened_by,
    openingCashCents:shift.opening_cash_cents, expectedCashCents:expected,
    countedCashCents:shift.counted_cash_cents, differenceCents:shift.difference_cents,
    closedAt:shift.closed_at, closedBy:shift.closed_by,
  }
}

function checkBalance(db,companyId,checkId) {
  const check=db.prepare('SELECT id,guest_name AS guestName,status,table_id AS tableId FROM food_checks WHERE company_id=? AND id=?')
    .get(companyId,checkId)
  if(!check)return null
  const total=db.prepare("SELECT COALESCE(SUM(total_cents),0) AS cents FROM food_orders WHERE company_id=? AND check_id=? AND status!='cancelled'")
    .get(companyId,checkId).cents
  const paid=db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS cents FROM food_payments WHERE company_id=? AND check_id=? AND voided_at IS NULL')
    .get(companyId,checkId).cents
  return {targetType:'check',targetId:checkId,guestName:check.guestName,
    status:check.status,tableId:check.tableId,totalCents:total,paidCents:paid,remainingCents:total-paid,shares:readCheckShares(db,companyId,checkId)}
}

function deliveryBalance(db,companyId,orderId) {
  const order=db.prepare("SELECT id,customer_name AS customerName,CASE WHEN delivery_returned_at IS NOT NULL THEN 'returned' WHEN delivery_failed_at IS NOT NULL THEN 'failed' ELSE status END AS status,total_cents AS totalCents FROM food_orders WHERE company_id=? AND id=? AND channel='delivery'")
    .get(companyId,orderId)
  if(!order)return null
  const paid=db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS cents FROM food_payments WHERE company_id=? AND order_id=? AND voided_at IS NULL')
    .get(companyId,orderId).cents
  return {targetType:'delivery',targetId:orderId,customerName:order.customerName,
    status:order.status,totalCents:order.totalCents,paidCents:paid,remainingCents:order.totalCents-paid}
}

function counterBalance(db,companyId,orderId) {
  const order=db.prepare("SELECT id,customer_name AS customerName,status,total_cents AS totalCents FROM food_orders WHERE company_id=? AND id=? AND channel='counter'")
    .get(companyId,orderId)
  if(!order)return null
  const paid=db.prepare('SELECT COALESCE(SUM(amount_cents),0) AS cents FROM food_payments WHERE company_id=? AND order_id=? AND voided_at IS NULL')
    .get(companyId,orderId).cents
  return {targetType:'counter',targetId:orderId,customerName:order.customerName,
    status:order.status,totalCents:order.totalCents,paidCents:paid,remainingCents:order.totalCents-paid}
}

function balance(db,companyId,targetType,targetId) {
  return targetType==='check' ? checkBalance(db,companyId,targetId) :
    targetType==='delivery' ? deliveryBalance(db,companyId,targetId) :
    targetType==='counter' ? counterBalance(db,companyId,targetId) : null
}

export function openFoodShift(db,actor,companyId,body) {
  if(!isBody(body,['idempotencyKey','openingCashCents'],['idempotencyKey','openingCashCents']) ||
    !nonnegative(body.openingCashCents))return failure('INVALID_CASH_SHIFT')
  return foodWrite(db,actor,companyId,CASHIERS,'register.shift.open',body,({companyId,actorId,now})=>{
    if(openShift(db,companyId))return failure('CASH_SHIFT_ALREADY_OPEN',409)
    const id=randomUUID()
    db.prepare("INSERT INTO food_cash_shifts(company_id,id,opened_by,status,opening_cash_cents,opened_at) VALUES(?,?,?,'open',?,?)")
      .run(companyId,id,actorId,body.openingCashCents,now)
    foodEvent(db,companyId,actorId,'register.shift_opened',id,{openingCashCents:body.openingCashCents},now)
    return {shift:publicShift(db,companyId,openShift(db,companyId))}
  })
}

export function recordFoodPayment(db,actor,companyId,body) {
  if(!isBody(body,['idempotencyKey','targetType','targetId','method','amountCents','externalReference','confirmed','shareId'],
     ['idempotencyKey','targetType','targetId','method','amountCents','confirmed']) ||
    !['check','delivery','counter'].includes(body.targetType) || !UUID.test(body.targetId) ||
    !['cash','pix','card'].includes(body.method) || !positiveInt(body.amountCents,MAX_CENTS) ||
    body.confirmed!==true ||
    (body.shareId!==undefined&&(body.targetType!=='check'||!UUID.test(body.shareId))) ||
    (body.externalReference!==undefined && !cleanText(body.externalReference,100,3)))
    return failure('INVALID_PAYMENT')
  const ref=body.externalReference===undefined ? null : cleanText(body.externalReference,100,3)
  return foodWrite(db,actor,companyId,CASHIERS,'register.payment',body,({companyId,actorId,now})=>{
    const shift=openShift(db,companyId)
    if(!shift)return failure('CASH_SHIFT_REQUIRED',409)
    const due=balance(db,companyId,body.targetType,body.targetId)
    if(!due)return failure('PAYMENT_TARGET_NOT_FOUND',404)
    if(['closed','cancelled','failed','returned'].includes(due.status))return failure('PAYMENT_TARGET_CLOSED',409)
    if(due.remainingCents < body.amountCents)return failure('PAYMENT_EXCEEDS_BALANCE',409)
    if(due.remainingCents <= 0)return failure('PAYMENT_ALREADY_SETTLED',409)
    const share=due.shares?.find(item=>item.id===body.shareId)
    if((due.shares?.length||body.shareId!==undefined)&&!share)return failure('PAYMENT_SHARE_REQUIRED',409)
    if(share&&share.remainingCents<body.amountCents)return failure('PAYMENT_EXCEEDS_SHARE',409)
    if(body.method==='cash' && actualCash(db,companyId,shift)+body.amountCents>BALANCE_CAP)return failure('CASH_BALANCE_LIMIT',409)
    const id=randomUUID()
    db.prepare("INSERT INTO food_payments(company_id,id,shift_id,target_type,check_id,order_id,method,amount_cents,external_reference,recorded_by,recorded_at,share_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(companyId,id,shift.id,body.targetType,body.targetType==='check'?body.targetId:null,
        body.targetType==='check'?null:body.targetId,body.method,body.amountCents,ref,actorId,now,share?.id??null)
    foodEvent(db,companyId,actorId,'register.payment_recorded',id,{
      targetType:body.targetType,targetId:body.targetId,method:body.method,amountCents:body.amountCents,
      verification:'manual_operator_attestation',shiftId:shift.id,shareId:share?.id??null,
    },now)
    return {payment:{id,shiftId:shift.id,targetType:body.targetType,targetId:body.targetId,
      method:body.method,amountCents:body.amountCents,externalReference:ref,
      verification:'manual_operator_attestation',status:'recorded',recordedAt:now},
      balance:balance(db,companyId,body.targetType,body.targetId)}
  })
}

export function voidFoodPayment(db,actor,companyId,paymentId,body) {
  if(!UUID.test(paymentId) ||
    !isBody(body,['idempotencyKey','reason','confirmed'],['idempotencyKey','reason','confirmed']) ||
    body.confirmed!==true || !cleanText(body.reason,120,8))
    return failure('INVALID_PAYMENT_VOID')
  return foodWrite(db,actor,companyId,MANAGERS,'register.payment.void:'+paymentId,body,({companyId,actorId,now})=>{
    const payment=db.prepare('SELECT * FROM food_payments WHERE company_id=? AND id=?').get(companyId,paymentId)
    if(!payment)return failure('PAYMENT_NOT_FOUND',404)
    if(payment.voided_at!==null)return failure('PAYMENT_ALREADY_VOIDED',409)
    const shift=db.prepare('SELECT status FROM food_cash_shifts WHERE company_id=? AND id=?')
      .get(companyId,payment.shift_id)
    if(shift?.status!=='open')return failure('PAYMENT_SHIFT_CLOSED',409)
    if(payment.method==='cash' && actualCash(db,companyId,
      db.prepare('SELECT * FROM food_cash_shifts WHERE company_id=? AND id=?').get(companyId,payment.shift_id)
    )-payment.amount_cents<0)return failure('INSUFFICIENT_CASH_TO_VOID',409)
    const due=balance(db,companyId,payment.target_type,payment.check_id??payment.order_id)
    if(!due || due.status==='closed')return failure('PAYMENT_TARGET_CLOSED',409)
    const reason=cleanText(body.reason,120,8)
    db.prepare('UPDATE food_payments SET voided_at=?,voided_by=?,void_reason=? WHERE company_id=? AND id=? AND voided_at IS NULL')
      .run(now,actorId,reason,companyId,paymentId)
    foodEvent(db,companyId,actorId,'register.payment_voided',paymentId,
      {reason,originalAmountCents:payment.amount_cents,method:payment.method,moneyRefunded:false},now)
    return {payment:{id:paymentId,status:'voided',moneyRefunded:false},
      balance:balance(db,companyId,payment.target_type,payment.check_id??payment.order_id)}
  })
}

export function recordFoodCashMovement(db,actor,companyId,body) {
  if(!isBody(body,['idempotencyKey','direction','amountCents','reason'],
    ['idempotencyKey','direction','amountCents','reason']) ||
    !['in','out'].includes(body.direction) || !positiveInt(body.amountCents,MAX_CENTS) ||
    !cleanText(body.reason,120,4))return failure('INVALID_CASH_MOVEMENT')
  return foodWrite(db,actor,companyId,CASHIERS,'register.cash.movement',body,({companyId,actorId,now})=>{
    const shift=openShift(db,companyId)
    if(!shift)return failure('CASH_SHIFT_REQUIRED',409)
    const available=actualCash(db,companyId,shift)
    if(body.direction==='out' && body.amountCents>available)return failure('INSUFFICIENT_CASH',409)
    if(body.direction==='in' && available+body.amountCents>BALANCE_CAP)return failure('CASH_BALANCE_LIMIT',409)
    const id=randomUUID(),reason=cleanText(body.reason,120,4)
    db.prepare('INSERT INTO food_cash_movements(company_id,id,shift_id,direction,amount_cents,reason,actor_id,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(companyId,id,shift.id,body.direction,body.amountCents,reason,actorId,now)
    foodEvent(db,companyId,actorId,'register.cash_movement',id,{shiftId:shift.id,direction:body.direction,
      amountCents:body.amountCents,reason},now)
    return {movement:{id,shiftId:shift.id,direction:body.direction,amountCents:body.amountCents,reason},
      expectedCashCents:actualCash(db,companyId,shift)}
  })
}

export function closeFoodShift(db,actor,companyId,shiftId,body) {
  if(!UUID.test(shiftId) ||
    !isBody(body,['idempotencyKey','countedCashCents','confirmed'],
      ['idempotencyKey','countedCashCents','confirmed']) ||
    !nonnegative(body.countedCashCents) || body.confirmed!==true)
    return failure('INVALID_CASH_CLOSE')
  return foodWrite(db,actor,companyId,CASHIERS,'register.shift.close:'+shiftId,body,({companyId,actorId,role,now})=>{
    const shift=db.prepare('SELECT * FROM food_cash_shifts WHERE company_id=? AND id=?')
      .get(companyId,shiftId)
    if(!shift)return failure('CASH_SHIFT_NOT_FOUND',404)
    if(shift.status!=='open')return failure('CASH_SHIFT_ALREADY_CLOSED',409)
    if(!MANAGERS.includes(role) && shift.opened_by!==actorId)return failure('CASH_SHIFT_OWNER_REQUIRED',403)
    const expected=actualCash(db,companyId,shift)
    if(!nonnegative(expected))return failure('CASH_BALANCE_LIMIT',409)
    const difference=body.countedCashCents-expected
    db.prepare("UPDATE food_cash_shifts SET status='closed',closed_by=?,closed_at=?,expected_cash_cents=?,counted_cash_cents=?,difference_cents=? WHERE company_id=? AND id=? AND status='open'")
      .run(actorId,now,expected,body.countedCashCents,difference,companyId,shiftId)
    foodEvent(db,companyId,actorId,'register.shift_closed',shiftId,
      {expectedCashCents:expected,countedCashCents:body.countedCashCents,differenceCents:difference},now)
    return {shift:publicShift(db,companyId,db.prepare('SELECT * FROM food_cash_shifts WHERE company_id=? AND id=?').get(companyId,shiftId))}
  })
}

export function readFoodRegister(db,user,companyId) {
  const access=foodAccess(db,user,companyId,CASHIERS)
  if(access.error)return access
  const shift=openShift(db,companyId)
  const checks=db.prepare("SELECT ch.id,ch.guest_name AS guestName,t.number AS tableNumber,ch.opened_at AS openedAt FROM food_checks ch JOIN food_tables t ON t.company_id=ch.company_id AND t.id=ch.table_id WHERE ch.company_id=? AND ch.status='open' ORDER BY ch.opened_at DESC LIMIT 100")
    .all(companyId).map(check=>({...check,...checkBalance(db,companyId,check.id)}))
  const deliveries=db.prepare("SELECT id FROM food_orders WHERE company_id=? AND channel='delivery' AND status!='cancelled' AND delivery_failed_at IS NULL ORDER BY created_at DESC LIMIT 100")
    .all(companyId).map(row=>deliveryBalance(db,companyId,row.id))
  const counterOrders=db.prepare("SELECT id FROM food_orders WHERE company_id=? AND channel='counter' AND status!='cancelled' ORDER BY created_at DESC LIMIT 100")
    .all(companyId).map(row=>counterBalance(db,companyId,row.id))
  const payments=db.prepare("SELECT p.id,p.shift_id AS shiftId,p.target_type AS targetType,p.check_id AS checkId,p.order_id AS orderId,p.share_id AS shareId,s.label AS shareLabel,p.method,p.amount_cents AS amountCents,p.verification,p.external_reference AS externalReference,p.recorded_at AS recordedAt,p.voided_at AS voidedAt,u.email AS operatorEmail FROM food_payments p LEFT JOIN food_check_shares s ON s.company_id=p.company_id AND s.id=p.share_id JOIN users u ON u.id=p.recorded_by WHERE p.company_id=? ORDER BY p.recorded_at DESC,p.id DESC LIMIT 100")
    .all(companyId)
  const movements=shift?db.prepare("SELECT id,direction,amount_cents AS amountCents,reason,created_at AS createdAt FROM food_cash_movements WHERE company_id=? AND shift_id=? ORDER BY created_at DESC,id DESC LIMIT 60")
    .all(companyId,shift.id):[]
  const lastShifts=db.prepare("SELECT * FROM food_cash_shifts WHERE company_id=? AND status='closed' ORDER BY closed_at DESC LIMIT 5")
    .all(companyId).map(row=>publicShift(db,companyId,row))
  return {register:{companyId,canWrite:accessForCompany(db,companyId).canWrite,shift:publicShift(db,companyId,shift),
    checks,deliveries,counterOrders,payments,movements,lastShifts,
    paymentDisclaimer:'Lançamentos manuais, não comprovam crédito bancário ou autorização fiscal.'}}
}

