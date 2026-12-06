import test from 'node:test'
import { readFoodClosePreview, setFoodCheckShares } from '../server/food-check-service.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createCompany, deleteCompany, updateCompanyStatus } from '../server/admin.mjs'
import { createSession } from '../server/store.mjs'
import { createFoodCategory, createFoodProduct, createFoodTable, openFoodCheck, submitFoodOrder, advanceFoodOrder, closeFoodCheck } from '../server/food-operations.mjs'
import { openFoodShift, readFoodRegister, recordFoodPayment, voidFoodPayment, closeFoodShift, recordFoodCashMovement } from '../server/food-cashier.mjs'

const id = () => randomUUID()
const cmd = (fields={}) => ({...fields, idempotencyKey:id()})
function setup() {
  const db = openDatabase(':memory:')
  const now = Date.now()
  const ids = {admin:id(), owner:id(), cashier:id(), waiter:id(), outsider:id()}
  const insert = db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for (const [name,userId] of Object.entries(ids))
    insert.run(userId,name+'@cashier.test','unused',name==='admin'?'superadmin':'user',now,now)
  const companyId = createCompany(db,{id:ids.admin},{name:'Pizzaria Caixa'}).company.id
  const otherId = createCompany(db,{id:ids.admin},{name:'Outra Pizzaria'}).company.id
  const addMember = db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
  for (const role of ['owner','cashier','waiter']) addMember.run(companyId,ids[role],role==='owner'?'owner':'member',role,now)
  const plan = db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get()
  db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
    .run(companyId,plan.id,now+86400000,now,now)
  const user = Object.fromEntries(Object.entries(ids).map(([name,userId])=>[name,{id:userId,sessionToken:createSession(db,userId)}]))
  const category = createFoodCategory(db,user.owner,companyId,cmd({name:'Pratos'})).category
  const product = createFoodProduct(db,user.owner,companyId,cmd({name:'Almoço',categoryId:category.id,priceCents:2650})).product
  const table = createFoodTable(db,user.owner,companyId,cmd({number:5})).table
  const check = openFoodCheck(db,user.waiter,companyId,cmd({checkId:id(),tableId:table.id,guestName:'Ana'})).check
  const order = submitFoodOrder(db,user.waiter,companyId,cmd({channel:'table',checkId:check.id,
    items:[{productId:product.id,quantity:2}],confirmed:true})).order
  return {db,companyId,otherId,user,ids,check,order,table,product}
}

test('cashier schema v19 and open shift are tenant scoped and idempotent',()=>{
  const f=setup()
  try {
    assert.ok(f.db.prepare('SELECT 1 FROM schema_migrations WHERE version=19').get())
    assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[])
    assert.equal(readFoodRegister(f.db,f.user.waiter,f.companyId).error,'FOOD_FORBIDDEN')
    assert.equal(readFoodRegister(f.db,f.user.owner,f.otherId).error,'TENANT_NOT_FOUND')
    const request=cmd({openingCashCents:5000})
    const shift=openFoodShift(f.db,f.user.cashier,f.companyId,request)
    assert.equal(shift.shift.openingCashCents,5000)
    assert.deepEqual(openFoodShift(f.db,f.user.cashier,f.companyId,request),shift)
    assert.equal(openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:0})).error,'CASH_SHIFT_ALREADY_OPEN')
  } finally {f.db.close()}
})

test('partial, split payments are exact-cent records, never bank-verified by implication',()=>{
  const f=setup()
  try {
    const shift=openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:10000})).shift
    assert.equal(closeFoodCheck(f.db,f.user.owner,f.companyId,f.check.id,cmd({confirmed:true})).error,'CHECK_HAS_PENDING_ORDERS')
    const partial=cmd({targetType:'check',targetId:f.check.id,method:'cash',amountCents:3000,confirmed:true})
    const paid=recordFoodPayment(f.db,f.user.cashier,f.companyId,partial)
    assert.equal(paid.payment.method,'cash')
    assert.equal(paid.payment.amountCents,3000)
    assert.equal(paid.payment.verification,'manual_operator_attestation')
    assert.deepEqual(recordFoodPayment(f.db,f.user.cashier,f.companyId,partial),paid)
    assert.equal(recordFoodPayment(f.db,f.user.waiter,f.companyId,{...partial,idempotencyKey:id()}).error,'FOOD_FORBIDDEN')
    const remaining=recordFoodPayment(f.db,f.user.cashier,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'pix',amountCents:2300,
      externalReference:'comprovante revisto pelo operador',confirmed:true
    }))
    assert.equal(remaining.balance.remainingCents,0)
    assert.equal(recordFoodPayment(f.db,f.user.cashier,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'card',amountCents:100,confirmed:true
    })).error,'PAYMENT_EXCEEDS_BALANCE')
    const cash=readFoodRegister(f.db,f.user.cashier,f.companyId)
    assert.equal(cash.register.shift.id,shift.id)
    assert.equal(cash.register.shift.expectedCashCents,13000)
    assert.equal(cash.register.checks[0].paidCents,5300)
    assert.equal(cash.register.checks[0].remainingCents,0)
    assert.equal(cash.register.payments.length,2)
    assert.equal(cash.register.payments.find(x=>x.method==='pix').verification,'manual_operator_attestation')
    assert.equal(closeFoodCheck(f.db,f.user.owner,f.companyId,f.check.id,cmd({confirmed:true})).error,'CHECK_HAS_PENDING_ORDERS')
    assert.ok(advanceFoodOrder(f.db,f.user.owner,f.companyId,f.order.id,cmd({status:'preparing'})).order)
    assert.ok(advanceFoodOrder(f.db,f.user.owner,f.companyId,f.order.id,cmd({status:'ready'})).order)
    assert.equal(closeFoodCheck(f.db,f.user.owner,f.companyId,f.check.id,cmd({confirmed:true})).check.status,'closed')
  } finally {f.db.close()}
})

test('payments cannot be invented, exceed balance, or be applied across companies',()=>{
  const f=setup()
  try {
    const request=cmd({targetType:'check',targetId:f.check.id,method:'pix',amountCents:5300,confirmed:true})
    assert.equal(recordFoodPayment(f.db,f.user.cashier,f.companyId,request).error,'CASH_SHIFT_REQUIRED')
    openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:0}))
    assert.equal(recordFoodPayment(f.db,f.user.cashier,f.companyId,{...request,confirmed:false,idempotencyKey:id()}).error,'INVALID_PAYMENT')
    assert.equal(recordFoodPayment(f.db,f.user.cashier,f.companyId,{...request,targetId:id(),idempotencyKey:id()}).error,'PAYMENT_TARGET_NOT_FOUND')
    assert.equal(recordFoodPayment(f.db,f.user.cashier,f.companyId,{...request,amountCents:5301,idempotencyKey:id()}).error,'PAYMENT_EXCEEDS_BALANCE')
    f.db.prepare("UPDATE billing_subscriptions SET status='suspended' WHERE company_id=?").run(f.companyId)
    assert.equal(recordFoodPayment(f.db,f.user.cashier,f.companyId,request).error,'FOOD_LICENSE_REQUIRED')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_payments').get().n,0)
  }finally{f.db.close()}
})

test('cash movements and counted cash close keep an immutable variance',()=>{
  const f=setup()
  try {
    const shift=openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:10000})).shift
    const move=recordFoodCashMovement(f.db,f.user.cashier,f.companyId,cmd({direction:'out',amountCents:2500,reason:'Troco da loja'}))
    assert.equal(move.movement.direction,'out')
    assert.equal(recordFoodCashMovement(f.db,f.user.cashier,f.companyId,cmd({direction:'out',amountCents:7501,reason:'Excede caixa'})).error,'INSUFFICIENT_CASH')
    const result=closeFoodShift(f.db,f.user.cashier,f.companyId,shift.id,cmd({countedCashCents:7400,confirmed:true}))
    assert.equal(result.shift.expectedCashCents,7500)
    assert.equal(result.shift.differenceCents,-100)
    assert.equal(result.shift.status,'closed')
    assert.equal(recordFoodPayment(f.db,f.user.cashier,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'cash',amountCents:100,confirmed:true
    })).error,'CASH_SHIFT_REQUIRED')
    assert.equal(openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:0})).shift.status,'open')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_cash_shifts WHERE company_id=?').get(f.companyId).n,2)
  }finally{f.db.close()}
})

test('manager void keeps history, restores check balance and rejects post-shift corrections',()=>{
  const f=setup()
  try {
    const shift=openFoodShift(f.db,f.user.owner,f.companyId,cmd({openingCashCents:0})).shift
    const payment=recordFoodPayment(f.db,f.user.cashier,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'cash',amountCents:2000,confirmed:true
    })).payment
    assert.equal(voidFoodPayment(f.db,f.user.cashier,f.companyId,payment.id,cmd({reason:'Corrigir valor',confirmed:true})).error,'FOOD_FORBIDDEN')
    const cancelled=voidFoodPayment(f.db,f.user.owner,f.companyId,payment.id,cmd({reason:'Valor registrado errado',confirmed:true}))
    assert.equal(cancelled.payment.status,'voided')
    assert.equal(cancelled.payment.moneyRefunded,false)
    assert.equal(readFoodRegister(f.db,f.user.owner,f.companyId).register.checks[0].remainingCents,5300)
    assert.equal(voidFoodPayment(f.db,f.user.owner,f.companyId,payment.id,cmd({reason:'Repetir anulação',confirmed:true})).error,'PAYMENT_ALREADY_VOIDED')
    const later=recordFoodPayment(f.db,f.user.cashier,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'card',amountCents:1000,confirmed:true
    })).payment
    assert.equal(closeFoodShift(f.db,f.user.owner,f.companyId,shift.id,cmd({countedCashCents:0,confirmed:true})).shift.status,'closed')
    assert.equal(voidFoodPayment(f.db,f.user.owner,f.companyId,later.id,
      cmd({reason:'Rever lançamento antigo',confirmed:true})).error,'PAYMENT_SHIFT_CLOSED')
  }finally{f.db.close()}
})

test('cash payment cannot be voided after funds were withdrawn, until replenished',()=>{
  const f=setup()
  try{
    openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:0}))
    const payment=recordFoodPayment(f.db,f.user.cashier,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'cash',amountCents:5000,confirmed:true
    })).payment
    assert.equal(recordFoodCashMovement(f.db,f.user.cashier,f.companyId,cmd({
      direction:'out',amountCents:4000,reason:'Recolhimento caixa'
    })).movement.direction,'out')
    const first=voidFoodPayment(f.db,f.user.owner,f.companyId,payment.id,
      cmd({reason:'Correção de pagamento',confirmed:true}))
    assert.equal(first.error,'INSUFFICIENT_CASH_TO_VOID')
    assert.equal(f.db.prepare('SELECT voided_at FROM food_payments WHERE id=?').get(payment.id).voided_at,null)
    recordFoodCashMovement(f.db,f.user.cashier,f.companyId,cmd({
      direction:'in',amountCents:4000,reason:'Reversao recolhimento'
    }))
    assert.equal(voidFoodPayment(f.db,f.user.owner,f.companyId,payment.id,
      cmd({reason:'Correção de pagamento',confirmed:true})).payment.status,'voided')
  }finally{f.db.close()}
})

test('delivery payments are scoped by order, not customer-controlled totals',()=>{
  const f=setup()
  try{
    openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:0}))
    const order=submitFoodOrder(f.db,f.user.owner,f.companyId,cmd({
      channel:'delivery',customerName:'Rita',deliveryAddress:'Rua Central 40',
      items:[{productId:f.product.id,quantity:1}],confirmed:true
    })).order
    const payment=recordFoodPayment(f.db,f.user.cashier,f.companyId,cmd({
      targetType:'delivery',targetId:order.id,method:'card',amountCents:2650,confirmed:true,
      externalReference:'Conferido na maquininha'
    }))
    assert.equal(payment.balance.remainingCents,0)
    assert.equal(payment.payment.verification,'manual_operator_attestation')
  }finally{f.db.close()}
})

test('administrative deletion preserves Food cash history without a platform invoice',()=>{
  const f=setup()
  try {
    const shift=openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:0})).shift
    const payment=recordFoodPayment(f.db,f.user.cashier,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'pix',amountCents:2000,confirmed:true
    })).payment
    assert.equal(updateCompanyStatus(f.db,f.user.admin,f.companyId,{status:'inactive'}).company.status,'inactive')
    assert.equal(deleteCompany(f.db,f.user.admin,f.companyId,{confirmName:'Pizzaria Caixa'}).error,'COMPANY_HAS_FOOD_CASH_RECORDS')
    assert.ok(f.db.prepare('SELECT 1 FROM food_payments WHERE id=? AND shift_id=?').get(payment.id,shift.id))
    assert.ok(f.db.prepare('SELECT 1 FROM companies WHERE id=?').get(f.companyId))
  }finally{f.db.close()}
})

test('split by people or by item allocates exact cents and keeps each payment within its share',()=>{
  const f=setup()
  try {
    const split=body=>setFoodCheckShares(f.db,f.user.cashier,f.companyId,f.check.id,cmd(body))
    const thirds=split({mode:'equal',people:[{label:'Ana'},{label:'Bia'},{label:'Caio'}]})
    assert.deepEqual(thirds.shares.map(share=>share.amountCents),[1767,1767,1766])
    const portion={orderId:f.order.id,position:1,quantity:1}
    assert.equal(split({mode:'items',people:[{label:'Ana',items:[portion]},{label:'Bia',items:[{...portion,quantity:2}]}]}).error,'INVALID_CHECK_SPLIT')
    const parts=split({mode:'items',people:[{label:'Ana',items:[portion]},{label:'Bia',items:[portion]}]})
    assert.deepEqual(parts.shares.map(share=>share.amountCents),[2650,2650])
    assert.ok(openFoodShift(f.db,f.user.cashier,f.companyId,cmd({openingCashCents:0})).shift)
    const payment=(amountCents,shareId)=>recordFoodPayment(f.db,f.user.cashier,f.companyId,
      cmd({targetType:'check',targetId:f.check.id,method:'pix',amountCents,confirmed:true,...(shareId&&{shareId})}))
    assert.equal(payment(1000).error,'PAYMENT_SHARE_REQUIRED')
    assert.equal(payment(2700,parts.shares[0].id).error,'PAYMENT_EXCEEDS_SHARE')
    assert.equal(payment(2650,parts.shares[0].id).balance.shares[0].remainingCents,0)
    assert.equal(split({mode:'clear'}).error,'CHECK_HAS_PAYMENTS')
    const settled=payment(2650,parts.shares[1].id).balance
    assert.equal(settled.remainingCents,0)
    assert.equal(settled.shares[1].remainingCents,0)
  }finally{f.db.close()}
})

test('close preview is tenant/role scoped and matches authoritative readiness, balance and settled closure',()=>{
  const f=setup()
  try {
    assert.equal(readFoodClosePreview(f.db,f.user.waiter,f.companyId,f.check.id).error,'FOOD_FORBIDDEN')
    assert.equal(readFoodClosePreview(f.db,f.user.owner,f.otherId,f.check.id).error,'TENANT_NOT_FOUND')
    assert.equal(readFoodClosePreview(f.db,f.user.owner,f.companyId,id()).error,'CHECK_NOT_FOUND')
    const initial=readFoodClosePreview(f.db,f.user.owner,f.companyId,f.check.id).preview
    assert.equal(initial.tableNumber,5)
    assert.equal(initial.guestName,'Ana')
    assert.equal(initial.totalCents,5300)
    assert.equal(initial.pendingOrders,1)
    assert.equal(initial.remainingCents,5300)
    assert.equal(initial.canClose,false)

    assert.ok(advanceFoodOrder(f.db,f.user.owner,f.companyId,f.order.id,cmd({status:'preparing'})).order)
    assert.ok(advanceFoodOrder(f.db,f.user.owner,f.companyId,f.order.id,cmd({status:'ready'})).order)
    const afterKitchen=readFoodClosePreview(f.db,f.user.owner,f.companyId,f.check.id).preview
    assert.equal(afterKitchen.pendingOrders,0)
    assert.equal(afterKitchen.canClose,false)
    openFoodShift(f.db,f.user.owner,f.companyId,cmd({openingCashCents:0}))
    recordFoodPayment(f.db,f.user.owner,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'cash',amountCents:2500,confirmed:true,
    }))
    const partial=readFoodClosePreview(f.db,f.user.owner,f.companyId,f.check.id).preview
    assert.equal(partial.paidCents,2500)
    assert.equal(partial.remainingCents,2800)
    assert.equal(partial.canClose,false)
    recordFoodPayment(f.db,f.user.owner,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,method:'pix',amountCents:2800,confirmed:true,
    }))
    const settled=readFoodClosePreview(f.db,f.user.owner,f.companyId,f.check.id).preview
    assert.equal(settled.canClose,true)
    assert.equal(settled.remainingCents,0)
    const close=cmd({confirmed:true})
    assert.equal(closeFoodCheck(f.db,f.user.owner,f.companyId,f.check.id,close).check.status,'closed')
    assert.equal(closeFoodCheck(f.db,f.user.owner,f.companyId,f.check.id,close).check.status,'closed')
    assert.equal(readFoodClosePreview(f.db,f.user.owner,f.companyId,f.check.id).preview.canClose,false)
    assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[])
  }finally{f.db.close()}
})
