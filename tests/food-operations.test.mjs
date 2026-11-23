import test from 'node:test'
import { moveFoodCheck, moveFoodOrder, readFoodCheckHistory } from '../server/food-check-service.mjs'
import { confirmFoodDeliveryReturn, reportFoodDeliveryFailure, saveFoodDeliveryZone } from '../server/food-delivery-service.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { initializeSchema } from '../server/db-schema.mjs'
import { createCompany } from '../server/admin.mjs'
import { createSession } from '../server/store.mjs'
import {
  createFoodCategory, createFoodProduct, createFoodTable, openFoodCheck,
  submitFoodOrder, advanceFoodOrder, assignFoodCourier, completeFoodDelivery, closeFoodCheck
} from '../server/food-operations.mjs'
import { foodSnapshot, assignedFoodDeliveries, foodCourierOrderCatalog, recentFoodEvents, readFoodPrintQueue } from '../server/food-read.mjs'
import { readFoodReport } from '../server/food-reports.mjs'
import { recordFoodExpense, readFoodExpenses } from '../server/food-expenses.mjs'
import { printJobAction, printJobPayload, configureFoodPrinter, setFoodPrintStation } from '../server/food-print.mjs'

const key=()=>randomUUID()
function fixture(){
  const db=openDatabase(':memory:'),now=Date.now()
  const ids={admin:key(),owner:key(),waiter:key(),courier:key(),other:key(),foreign:key()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for(const [name,id] of Object.entries(ids))
    insert.run(id,name+'@food.test','unused',name==='admin'?'superadmin':'user',now,now)
  const companyId=createCompany(db,{id:ids.admin},{name:'Food A'}).company.id
  const foreignId=createCompany(db,{id:ids.admin},{name:'Food B'}).company.id
  const membership=db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
  membership.run(companyId,ids.owner,'owner','owner',now)
  membership.run(companyId,ids.waiter,'member','waiter',now)
  membership.run(companyId,ids.courier,'member','courier',now)
  membership.run(companyId,ids.other,'member','cashier',now)
  membership.run(foreignId,ids.foreign,'owner','owner',now)
  const plan=db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get().id
  const active=db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
  active.run(companyId,plan,now+7*86400000,now,now)
  active.run(foreignId,plan,now+7*86400000,now,now)
  const users=Object.fromEntries(Object.entries(ids).map(([name,id])=>
    [name,{id,sessionToken:createSession(db,id)}]))
  return {db,companyId,foreignId,users,ids}
}
function catalog(f){
  const category=createFoodCategory(f.db,f.users.owner,f.companyId,{name:'Almoço',idempotencyKey:key()}).category
  const product=createFoodProduct(f.db,f.users.owner,f.companyId,{name:'Prato feito',categoryId:category.id,priceCents:2590,idempotencyKey:key()}).product
  const table=createFoodTable(f.db,f.users.owner,f.companyId,{number:7,idempotencyKey:key()}).table
  return {category,product,table}
}
function open(f,tableId){
  return openFoodCheck(f.db,f.users.waiter,f.companyId,{
    checkId:key(),tableId,guestName:'Ana Souza',idempotencyKey:key()
  })
}
function order(f,checkId,productId){
  return submitFoodOrder(f.db,f.users.waiter,f.companyId,{
    channel:'table',checkId,items:[{productId,quantity:2}],confirmed:true,idempotencyKey:key()
  })
}

test('schema 18 adds courier role, order tables and remains idempotent',()=>{
  const f=fixture()
  try{
    assert.ok(f.db.prepare('SELECT 1 FROM schema_migrations WHERE version=18').get())
    assert.equal(f.db.prepare("SELECT tenant_role FROM company_memberships WHERE user_id=? AND company_id=?").get(f.ids.courier,f.companyId).tenant_role,'courier')
    assert.equal(f.db.prepare('PRAGMA foreign_key_check').all().length,0)
    assert.ok(f.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='food_print_jobs'").get())
  }finally{f.db.close()}
})

test('waiter confirms timed table check; duplicate offline replay prints exactly one ticket',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    assert.equal(createFoodCategory(f.db,f.users.waiter,f.companyId,{name:'Invasão',idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    const command={checkId:key(),tableId:table.id,guestName:'  Ana   Souza  ',idempotencyKey:key()}
    const first=openFoodCheck(f.db,f.users.waiter,f.companyId,command)
    assert.equal(first.check.guestName,'Ana Souza')
    assert.deepEqual(openFoodCheck(f.db,f.users.waiter,f.companyId,command),first)
    assert.equal(open(f,table.id).error,'TABLE_OCCUPIED')
    const payload={channel:'table',checkId:command.checkId,items:[{productId:product.id,quantity:2}],confirmed:true,idempotencyKey:key()}
    const created=submitFoodOrder(f.db,f.users.waiter,f.companyId,payload)
    assert.equal(created.order.totalCents,5180)
    assert.equal(created.order.status,'confirmed')
    assert.deepEqual(submitFoodOrder(f.db,f.users.waiter,f.companyId,payload),created)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_orders WHERE company_id=?').get(f.companyId).n,1)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_print_jobs WHERE company_id=?').get(f.companyId).n,1)
    assert.equal(submitFoodOrder(f.db,f.users.waiter,f.companyId,{...payload,items:[{productId:product.id,quantity:1}]}).error,'IDEMPOTENCY_CONFLICT')
    const rows=foodSnapshot(f.db,f.users.waiter,f.companyId).snapshot
    assert.equal(rows.tables[0].guestName,'Ana Souza')
    assert.ok(rows.tables[0].openedAt)
    assert.equal(rows.summary.occupiedTables,1)
    assert.equal(rows.printJobs.length,0)
    assert.equal(closeFoodCheck(f.db,f.users.owner,f.companyId,command.checkId,{idempotencyKey:key(),confirmed:true}).error,'CHECK_HAS_PENDING_ORDERS')
  }finally{f.db.close()}
})

test('role and tenant boundaries are rechecked after revocation and after licensing expiry',()=>{
  const f=fixture()
  try{
    const {table}=catalog(f)
    const attempt={checkId:key(),tableId:table.id,guestName:'Cliente Real',idempotencyKey:key()}
    assert.equal(openFoodCheck(f.db,f.users.foreign,f.companyId,attempt).error,'TENANT_NOT_FOUND')
    assert.equal(foodSnapshot(f.db,f.users.foreign,f.companyId).error,'TENANT_NOT_FOUND')
    assert.equal(openFoodCheck(f.db,f.users.courier,f.companyId,attempt).error,'FOOD_FORBIDDEN')
    f.db.prepare('DELETE FROM company_memberships WHERE company_id=? AND user_id=?').run(f.companyId,f.ids.waiter)
    assert.equal(openFoodCheck(f.db,f.users.waiter,f.companyId,attempt).error,'TENANT_NOT_FOUND')
    f.db.prepare("UPDATE billing_subscriptions SET status='suspended' WHERE company_id=?").run(f.companyId)
    assert.equal(createFoodTable(f.db,f.users.owner,f.companyId,{number:8,idempotencyKey:key()}).error,'FOOD_LICENSE_REQUIRED')
    assert.equal(foodSnapshot(f.db,f.users.owner,f.companyId).snapshot.canWrite,false)
  }finally{f.db.close()}
})

test('print spool requires explicit physical confirmation and never auto-retries',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const check=open(f,table.id).check
    const created=order(f,check.id,product.id).order
    const jobId=created.printJobId
    const settings=configureFoodPrinter(f.db,f.users.owner,f.companyId,{paperWidthMm:58,idempotencyKey:key()})
    assert.equal(settings.printer.paperWidthMm,58)
    const receipt=printJobPayload(f.db,f.companyId,jobId).receipt
    assert.match(receipt.heading,/NAO FISCAL/)
    assert.equal(receipt.paperWidthMm,58)
    assert.equal(receipt.items[0].quantity,2)
    assert.equal(receipt.items[0].unit_price_cents,2590)
    const claimed=printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'claim',idempotencyKey:key()})
    assert.equal(claimed.printJob.status,'claimed')
    assert.equal(printJobAction(f.db,f.users.other,f.companyId,jobId,{action:'confirm',confirmed:true,idempotencyKey:key()}).error,'PRINT_JOB_NOT_CLAIMED')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'claim',idempotencyKey:key()}).error,'PRINT_JOB_NOT_QUEUED')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'confirm',confirmed:true,idempotencyKey:key()}).error,'PRINT_NOT_STARTED')
    const authorization={action:'start',idempotencyKey:key()}
    assert.equal(printJobPayload(f.db,f.companyId,jobId,f.users.owner.id).job.canStart,true)
    assert.equal(printJobPayload(f.db,f.companyId,jobId,f.users.other.id).job.canStart,false)
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,authorization).printJob.started,true)
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,authorization).error,'PRINT_ALREADY_STARTED')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{...authorization,idempotencyKey:key()}).error,'PRINT_ALREADY_STARTED')
    const ack=printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'confirm',confirmed:true,idempotencyKey:key()})
    assert.equal(ack.printJob.status,'confirmed')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'retry',confirmed:true,idempotencyKey:key()}).error,'PRINT_RETRY_NOT_ALLOWED')
    assert.ok(recentFoodEvents(f.db,f.users.owner,f.companyId).events.some(e=>e.event==='print.confirmed_manually'))
  }finally{f.db.close()}
})

test('expired print claim becomes uncertain and needs manager-authorized retry',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const check=open(f,table.id).check
    const created=order(f,check.id,product.id).order
    const jobId=created.printJobId
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'claim',idempotencyKey:key()}).printJob.status,'claimed')
    f.db.prepare('UPDATE food_print_jobs SET lease_until=1 WHERE company_id=? AND id=?').run(f.companyId,jobId)
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'confirm',confirmed:true,idempotencyKey:key()}).printJob.status,'uncertain')
    assert.equal(f.db.prepare('SELECT status FROM food_print_jobs WHERE company_id=? AND id=?').get(f.companyId,jobId).status,'uncertain')
    assert.equal(printJobAction(f.db,f.users.other,f.companyId,jobId,{action:'retry',confirmed:true,idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'retry',confirmed:true,idempotencyKey:key()}).printJob.status,'queued')
    assert.equal(f.db.prepare('SELECT attempts FROM food_print_jobs WHERE company_id=? AND id=?').get(f.companyId,jobId).attempts,1)
  }finally{f.db.close()}
})

test('review of an expired print claim is explicit and never generates a second order',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const check=open(f,table.id).check
    const created=order(f,check.id,product.id).order
    const jobId=created.printJobId
    const first=printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'claim',idempotencyKey:key()})
    assert.equal(first.printJob.status,'claimed')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'review',idempotencyKey:key()}).error,'PRINT_REVIEW_NOT_NEEDED')
    f.db.prepare('UPDATE food_print_jobs SET lease_until=1 WHERE company_id=? AND id=?').run(f.companyId,jobId)
    const reviewed=printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'review',idempotencyKey:key()})
    assert.equal(reviewed.printJob.status,'uncertain')
    assert.equal(printJobAction(f.db,f.users.other,f.companyId,jobId,{action:'retry',confirmed:true,idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'retry',confirmed:true,idempotencyKey:key()}).printJob.status,'queued')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_orders WHERE company_id=?').get(f.companyId).n,1)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_print_jobs WHERE company_id=?').get(f.companyId).n,1)
  }finally{f.db.close()}
})

test('paper already printed can be acknowledged manually after an uncertain lease without a reprint',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const check=open(f,table.id).check
    const created=order(f,check.id,product.id).order
    const jobId=created.printJobId
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'claim',idempotencyKey:key()}).printJob.status,'claimed')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'start',idempotencyKey:key()}).printJob.started,true)
    f.db.prepare('UPDATE food_print_jobs SET lease_until=1 WHERE company_id=? AND id=?').run(f.companyId,jobId)
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'review',idempotencyKey:key()}).printJob.status,'uncertain')
    assert.equal(printJobAction(f.db,f.users.other,f.companyId,jobId,{action:'acknowledge',confirmed:true,idempotencyKey:key()}).error,'PRINT_ACK_FORBIDDEN')
    const ack=printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'acknowledge',confirmed:true,idempotencyKey:key()})
    assert.equal(ack.printJob.status,'confirmed')
    assert.equal(f.db.prepare('SELECT attempts FROM food_print_jobs WHERE company_id=? AND id=?').get(f.companyId,jobId).attempts,1)
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'retry',confirmed:true,idempotencyKey:key()}).error,'PRINT_RETRY_NOT_ALLOWED')
    assert.ok(recentFoodEvents(f.db,f.users.owner,f.companyId).events.some(event=>event.event==='print.uncertain_acknowledged_manually'))
  }finally{f.db.close()}
})

test('a cancelled order cannot be printed or retried',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const check=open(f,table.id).check
    const created=order(f,check.id,product.id).order
    assert.equal(advanceFoodOrder(f.db,f.users.owner,f.companyId,created.id,{status:'cancelled',idempotencyKey:key()}).order.status,'cancelled')
    const job=f.db.prepare('SELECT status,last_error FROM food_print_jobs WHERE company_id=? AND order_id=?').get(f.companyId,created.id)
    assert.equal(job.status,'failed')
    assert.equal(job.last_error,'ORDER_CANCELLED')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,created.printJobId,{action:'retry',confirmed:true,idempotencyKey:key()}).error,'ORDER_CANCELLED')
  }finally{f.db.close()}
})

test('delivery is only visible to assigned courier and has guarded transitions',()=>{
  const f=fixture()
  try{
    const {product}=catalog(f)
    const delivery=submitFoodOrder(f.db,f.users.owner,f.companyId,{
      channel:'delivery',customerName:'Rita',deliveryAddress:'Rua das Flores 42',
      items:[{productId:product.id,quantity:1}],confirmed:true,idempotencyKey:key()
    }).order
    assert.equal(assignedFoodDeliveries(f.db,f.users.courier,f.companyId).deliveries.length,0)
    assert.equal(assignedFoodDeliveries(f.db,f.users.waiter,f.companyId).error,'FOOD_FORBIDDEN')
    assert.equal(completeFoodDelivery(f.db,f.users.courier,f.companyId,delivery.id,{idempotencyKey:key(),confirmed:true}).error,'DELIVERY_NOT_FOUND')
    assert.equal(assignFoodCourier(f.db,f.users.owner,f.companyId,delivery.id,{courierId:f.users.waiter.id,idempotencyKey:key()}).error,'COURIER_NOT_FOUND')
    assert.ok(assignFoodCourier(f.db,f.users.owner,f.companyId,delivery.id,{courierId:f.users.courier.id,idempotencyKey:key()}).delivery)
    assert.equal(assignedFoodDeliveries(f.db,f.users.courier,f.companyId).deliveries.length,1)
    assert.equal(completeFoodDelivery(f.db,f.users.courier,f.companyId,delivery.id,{idempotencyKey:key(),confirmed:true}).error,'DELIVERY_NOT_DISPATCHED')
    assert.equal(advanceFoodOrder(f.db,f.users.owner,f.companyId,delivery.id,{status:'ready',idempotencyKey:key()}).error,'INVALID_ORDER_TRANSITION')
    assert.ok(advanceFoodOrder(f.db,f.users.owner,f.companyId,delivery.id,{status:'preparing',idempotencyKey:key()}).order)
    assert.ok(advanceFoodOrder(f.db,f.users.owner,f.companyId,delivery.id,{status:'ready',idempotencyKey:key()}).order)
    assert.ok(advanceFoodOrder(f.db,f.users.owner,f.companyId,delivery.id,{status:'dispatched',idempotencyKey:key()}).order)
    assert.equal(completeFoodDelivery(f.db,f.users.courier,f.companyId,delivery.id,{idempotencyKey:key(),confirmed:true}).delivery.status,'delivered')
  }finally{f.db.close()}
})

test('a committed offline operation can be acknowledged after a later license suspension',()=>{
  const f=fixture()
  try{
    const {table}=catalog(f)
    const payload={checkId:key(),tableId:table.id,guestName:'Pedido Preservado',idempotencyKey:key()}
    const first=openFoodCheck(f.db,f.users.waiter,f.companyId,payload)
    assert.ok(first.check)
    f.db.prepare("UPDATE billing_subscriptions SET status='suspended' WHERE company_id=?").run(f.companyId)
    assert.deepEqual(openFoodCheck(f.db,f.users.waiter,f.companyId,payload),first)
    assert.equal(openFoodCheck(f.db,f.users.waiter,f.companyId,{...payload,idempotencyKey:key(),checkId:key()}).error,'FOOD_LICENSE_REQUIRED')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_checks WHERE company_id=?').get(f.companyId).n,1)
  }finally{f.db.close()}
})

test('sessions are required for all Food writes, including cached offline commands',()=>{
  const f=fixture()
  try{
    const {table}=catalog(f)
    const body={checkId:key(),tableId:table.id,guestName:'Ana Maria',idempotencyKey:key()}
    f.db.prepare('DELETE FROM sessions WHERE user_id=?').run(f.ids.waiter)
    assert.equal(openFoodCheck(f.db,f.users.waiter,f.companyId,body).error,'UNAUTHENTICATED')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_checks').get().n,0)
  }finally{f.db.close()}
})

test('managers recover a dispatched order after the assigned courier loses access',()=>{
  const f=fixture()
  try{
    const {product}=catalog(f)
    const delivery=submitFoodOrder(f.db,f.users.owner,f.companyId,{
      channel:'delivery',customerName:'Cliente QA',deliveryAddress:'Rua de teste, 100',
      items:[{productId:product.id,quantity:1}],confirmed:true,idempotencyKey:key()
    }).order
    const assign=user=>assignFoodCourier(f.db,f.users.owner,f.companyId,delivery.id,{courierId:user.id,idempotencyKey:key()})
    const status=value=>advanceFoodOrder(f.db,f.users.owner,f.companyId,delivery.id,{status:value,idempotencyKey:key()})
    assert.ok(assign(f.users.courier).delivery)
    assert.ok(status('preparing').order)
    assert.ok(status('ready').order)
    f.db.prepare("UPDATE company_memberships SET tenant_role='courier' WHERE company_id=? AND user_id=?").run(f.companyId,f.ids.other)
    f.db.prepare("UPDATE company_memberships SET tenant_role='waiter' WHERE company_id=? AND user_id=?").run(f.companyId,f.ids.courier)
    assert.equal(status('dispatched').error,'COURIER_REQUIRED')
    assert.ok(assign(f.users.other).delivery)
    assert.ok(status('dispatched').order)
    f.db.prepare("UPDATE company_memberships SET tenant_role='courier' WHERE company_id=? AND user_id=?").run(f.companyId,f.ids.courier)
    assert.equal(assign(f.users.courier).error,'DELIVERY_ALREADY_DISPATCHED')
    f.db.prepare("UPDATE company_memberships SET tenant_role='cashier' WHERE company_id=? AND user_id=?").run(f.companyId,f.ids.other)
    assert.equal(foodSnapshot(f.db,f.users.owner,f.companyId).snapshot.orders[0].courierId,null)
    assert.ok(assign(f.users.courier).delivery)
    assert.equal(assignedFoodDeliveries(f.db,f.users.courier,f.companyId,'active').deliveries[0].id,delivery.id)
    assert.equal(completeFoodDelivery(f.db,f.users.courier,f.companyId,delivery.id,{confirmed:true,idempotencyKey:key()}).delivery.status,'delivered')
    assert.ok(recentFoodEvents(f.db,f.users.owner,f.companyId).events.some(event=>event.event==='delivery.reassigned_after_dispatch'))
  }finally{f.db.close()}
})

test('unfinished orders outrank recent history and all pages remain reachable',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const check=open(f,table.id).check
    const pending=order(f,check.id,product.id).order
    const row=f.db.prepare("INSERT INTO food_orders(company_id,id,check_id,channel,customer_name,status,total_cents,created_by,created_at,updated_at) VALUES(?,?,?,'table','QA','ready',1,?,?,?)")
    for(let n=1;n<=105;n++)row.run(f.companyId,key(),check.id,f.ids.owner,pending.createdAt+n,pending.createdAt+n)
    const first=foodSnapshot(f.db,f.users.owner,f.companyId).snapshot
    assert.equal(first.orders[0].id,pending.id)
    assert.equal(first.hasMoreOrders,true)
    const second=foodSnapshot(f.db,f.users.owner,f.companyId,2).snapshot
    assert.equal(second.ordersPage,2)
    assert.equal(second.orders.length,6)
    assert.equal(second.hasMoreOrders,false)
    assert.equal(foodSnapshot(f.db,f.users.owner,f.companyId,'-1').error,'INVALID_FOOD_PAGE')
  }finally{f.db.close()}
})

test('v21 migration keeps existing print attempts and sends old claims for manual review',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const check=open(f,table.id).check
    const first=order(f,check.id,product.id).order
    const second=order(f,check.id,product.id).order
    printJobAction(f.db,f.users.owner,f.companyId,first.printJobId,{action:'claim',idempotencyKey:key()})
    f.db.exec('ALTER TABLE food_print_jobs DROP COLUMN started_at; DELETE FROM schema_migrations WHERE version=21')
    initializeSchema(f.db)
    initializeSchema(f.db)
    const find=f.db.prepare('SELECT status,attempts,claimed_by AS claimedBy,started_at AS startedAt,last_error AS lastError FROM food_print_jobs WHERE id=?')
    assert.deepEqual({...find.get(first.printJobId)},{
      status:'uncertain',attempts:1,claimedBy:f.ids.owner,startedAt:null,lastError:'LEGACY_PRINT_REVIEW',
    })
    assert.equal(find.get(second.printJobId).status,'queued')
    assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[])
  }finally{f.db.close()}
})

test('notes and station tickets survive transferring an order between open tables',()=>{
  const f=fixture()
  try{
    const {category,product,table}=catalog(f)
    const drink=createFoodProduct(f.db,f.users.owner,f.companyId,{categoryId:category.id,name:'Suco',priceCents:800,idempotencyKey:key()}).product
    assert.ok(setFoodPrintStation(f.db,f.users.owner,f.companyId,drink.id,{station:'bar',idempotencyKey:key()}).product)
    const source=open(f,table.id).check
    const destination=createFoodTable(f.db,f.users.owner,f.companyId,{number:8,idempotencyKey:key()}).table
    const second=open(f,destination.id).check
    const third=createFoodTable(f.db,f.users.owner,f.companyId,{number:9,idempotencyKey:key()}).table
    const request={checkId:source.id,channel:'table',confirmed:true,idempotencyKey:key(),
      items:[{productId:product.id,quantity:2,note:'Sem cebola'},{productId:drink.id,quantity:1,note:'Sem gelo'}]}
    const placed=submitFoodOrder(f.db,f.users.waiter,f.companyId,request)
    assert.equal(placed.order.totalCents,5980)
    assert.equal(placed.order.printJobIds.length,2)
    assert.deepEqual(submitFoodOrder(f.db,f.users.waiter,f.companyId,request),placed)
    const [kitchen,bar]=placed.order.printJobIds.map(id=>printJobPayload(f.db,f.companyId,id).receipt)
    assert.deepEqual(kitchen.items.map(item=>[item.name,item.note]),[['Prato feito','Sem cebola']])
    assert.deepEqual(bar.items.map(item=>[item.name,item.note]),[['Suco','Sem gelo']])
    assert.equal(readFoodPrintQueue(f.db,f.users.owner,f.companyId,'bar').jobs.length,1)
    assert.equal(moveFoodCheck(f.db,f.users.waiter,f.companyId,source.id,{tableId:destination.id,idempotencyKey:key()}).error,'TABLE_OCCUPIED')
    assert.equal(moveFoodCheck(f.db,f.users.waiter,f.companyId,source.id,{tableId:third.id,idempotencyKey:key()}).check.tableNumber,9)
    assert.equal(readFoodCheckHistory(f.db,f.users.waiter,f.companyId,source.id).orders[0].items[0].note,'Sem cebola')
    assert.equal(moveFoodOrder(f.db,f.users.waiter,f.companyId,placed.order.id,{checkId:second.id,idempotencyKey:key()}).checkId,second.id)
    assert.equal(readFoodCheckHistory(f.db,f.users.waiter,f.companyId,source.id).totalCents,0)
    assert.equal(readFoodCheckHistory(f.db,f.users.waiter,f.companyId,second.id).totalCents,5980)
    assert.equal(printJobPayload(f.db,f.companyId,placed.order.printJobId).receipt.tableNumber,8)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_print_jobs').get().n,2)
  }finally{f.db.close()}
})

test('delivery zone prices are snapshotted and unsuccessful orders require managerial return',()=>{
  const f=fixture()
  try {
    const {product}=catalog(f)
    const zone=saveFoodDeliveryZone(f.db,f.users.owner,f.companyId,
      {name:'Centro',feeCents:450,etaMinutes:35,active:true,idempotencyKey:key()}).zone
    const input={channel:'delivery',customerName:'Cliente QA',deliveryAddress:'Rua aberta, 123',
      items:[{productId:product.id,quantity:1}],confirmed:true}
    assert.equal(submitFoodOrder(f.db,f.users.owner,f.companyId,{...input,idempotencyKey:key()}).error,'DELIVERY_ZONE_REQUIRED')
    assert.equal(submitFoodOrder(f.db,f.users.owner,f.companyId,{...input,deliveryZoneId:zone.id,
      expectedDeliveryFeeCents:100,idempotencyKey:key()}).error,'DELIVERY_FEE_CHANGED')
    const order=submitFoodOrder(f.db,f.users.owner,f.companyId,{...input,deliveryZoneId:zone.id,
      expectedDeliveryFeeCents:450,idempotencyKey:key()}).order
    assert.equal(order.totalCents,3040)
    assert.ok(saveFoodDeliveryZone(f.db,f.users.owner,f.companyId,
      {id:zone.id,name:'Centro Histórico',feeCents:700,etaMinutes:50,active:true,idempotencyKey:key()}).zone)
    assert.ok(assignFoodCourier(f.db,f.users.owner,f.companyId,order.id,{courierId:f.ids.courier,idempotencyKey:key()}).delivery)
    for(const status of ['preparing','ready','dispatched'])
      assert.ok(advanceFoodOrder(f.db,f.users.owner,f.companyId,order.id,{status,idempotencyKey:key()}).order)
    const delivery=assignedFoodDeliveries(f.db,f.users.courier,f.companyId,'active').deliveries[0]
    assert.equal(delivery.deliveryZone,'Centro')
    assert.equal(delivery.deliveryFeeCents,450)
    assert.equal(delivery.deliveryEtaAt-order.createdAt,35*60000)
    assert.equal(reportFoodDeliveryFailure(f.db,f.users.courier,f.companyId,order.id,{reason:'Cliente ausente',idempotencyKey:key()}).delivery.status,'failed')
    assert.equal(completeFoodDelivery(f.db,f.users.courier,f.companyId,order.id,{confirmed:true,idempotencyKey:key()}).error,'DELIVERY_NOT_DISPATCHED')
    assert.equal(confirmFoodDeliveryReturn(f.db,f.users.owner,f.companyId,order.id,{confirmed:true,idempotencyKey:key()}).delivery.status,'returned')
    assert.equal(assignedFoodDeliveries(f.db,f.users.courier,f.companyId,'active').deliveries.length,0)
    assert.equal(assignedFoodDeliveries(f.db,f.users.courier,f.companyId,'history').deliveries[0].deliveryFailure,'Cliente ausente')
  }finally{f.db.close()}
})


test('courier creates delivery orders from a scoped catalog but cannot manage the restaurant',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const view=foodCourierOrderCatalog(f.db,f.users.courier,f.companyId)
    assert.equal(view.catalog.products.length,1)
    assert.equal(view.catalog.products[0].priceCents,2590)
    assert.equal(foodCourierOrderCatalog(f.db,f.users.waiter,f.companyId).error,'FOOD_FORBIDDEN')
    assert.equal(foodCourierOrderCatalog(f.db,f.users.courier,f.foreignId).error,'TENANT_NOT_FOUND')
    const payload={channel:'delivery',customerName:'Ana da Silva',deliveryAddress:'Rua Central, 125',
      items:[{productId:product.id,quantity:2}],confirmed:true,idempotencyKey:key()}
    const created=submitFoodOrder(f.db,f.users.courier,f.companyId,payload)
    assert.ok(created.order?.id)
    assert.equal(created.order.totalCents,5180)
    assert.deepEqual(submitFoodOrder(f.db,f.users.courier,f.companyId,payload),created)
    assert.equal(foodSnapshot(f.db,f.users.courier,f.companyId).error,'FOOD_FORBIDDEN')
    assert.equal(readFoodReport(f.db,f.users.courier,f.companyId).error,'FOOD_FORBIDDEN')
    assert.equal(submitFoodOrder(f.db,f.users.courier,f.companyId,{channel:'table',
      checkId:key(),items:[{productId:product.id,quantity:1}],confirmed:true,
      idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    assert.equal(openFoodCheck(f.db,f.users.courier,f.companyId,
      {tableId:table.id,checkId:key(),guestName:'Cliente',idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    assert.equal(assignFoodCourier(f.db,f.users.courier,f.companyId,created.order.id,
      {courierId:f.ids.courier,idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    assert.equal(submitFoodOrder(f.db,f.users.courier,f.foreignId,
      {...payload,idempotencyKey:key()}).error,'TENANT_NOT_FOUND')
  }finally{f.db.close()}
})

test('manual Food expenses are authenticated, auditable, idempotent and tenant isolated',()=>{
  const f=fixture()
  try{
    assert.ok(f.db.prepare('SELECT 1 FROM schema_migrations WHERE version=23').get())
    const input={description:'Compra de ingredientes',category:'supplies',
      amountCents:17890,idempotencyKey:key()}
    const recorded=recordFoodExpense(f.db,f.users.owner,f.companyId,input)
    assert.equal(recorded.expense.amountCents,17890)
    assert.deepEqual(recordFoodExpense(f.db,f.users.owner,f.companyId,input),recorded)
    assert.equal(recordFoodExpense(f.db,f.users.owner,f.companyId,{...input,amountCents:1}).error,'IDEMPOTENCY_CONFLICT')
    assert.equal(recordFoodExpense(f.db,f.users.courier,f.companyId,
      {...input,idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    assert.equal(recordFoodExpense(f.db,f.users.waiter,f.companyId,
      {...input,idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    assert.equal(recordFoodExpense(f.db,f.users.other,f.companyId,
      {...input,idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    assert.equal(recordFoodExpense(f.db,f.users.owner,f.companyId,
      {...input,amountCents:-500,idempotencyKey:key()}).error,'INVALID_EXPENSE')
    assert.equal(readFoodExpenses(f.db,f.users.owner,f.companyId,7).expenses.totalCents,17890)
    assert.equal(readFoodExpenses(f.db,f.users.courier,f.companyId,7).error,'FOOD_FORBIDDEN')
    assert.equal(readFoodExpenses(f.db,f.users.owner,f.foreignId,7).error,'TENANT_NOT_FOUND')
    assert.equal(readFoodReport(f.db,f.users.owner,f.companyId,7).report.expenses.totalCents,17890)
    assert.equal(readFoodReport(f.db,f.users.owner,f.foreignId,7).error,'TENANT_NOT_FOUND')
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM food_events WHERE company_id=? AND event='expense.recorded'")
      .get(f.companyId).n,1)
  }finally{f.db.close()}
})


test('owner can open a free table from the mobile workflow and create a real printable order',()=>{
  const f=fixture()
  try{
    const {product,table}=catalog(f)
    const checkCommand={checkId:key(),tableId:table.id,guestName:'Cliente Mobile',idempotencyKey:key()}
    const opened=openFoodCheck(f.db,f.users.owner,f.companyId,checkCommand)
    assert.equal(opened.check.guestName,'Cliente Mobile')
    assert.deepEqual(openFoodCheck(f.db,f.users.owner,f.companyId,checkCommand),opened)
    const taken=foodSnapshot(f.db,f.users.owner,f.companyId).snapshot
    assert.equal(taken.summary.occupiedTables,1)
    assert.equal(taken.tables.find(item=>item.id===table.id)?.checkId,opened.check.id)
    const orderCommand={
      channel:'table',checkId:opened.check.id,
      items:[{productId:product.id,quantity:2,note:'Sem cebola'}],
      confirmed:true,idempotencyKey:key()
    }
    const confirmed=submitFoodOrder(f.db,f.users.owner,f.companyId,orderCommand)
    assert.equal(confirmed.order.status,'confirmed')
    assert.equal(confirmed.order.totalCents,5180)
    assert.deepEqual(submitFoodOrder(f.db,f.users.owner,f.companyId,orderCommand),confirmed)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM food_print_jobs WHERE company_id=?').get(f.companyId).count,1)
    assert.equal(closeFoodCheck(f.db,f.users.owner,f.companyId,opened.check.id,{idempotencyKey:key(),confirmed:true}).error,'CHECK_HAS_PENDING_ORDERS')
  }finally{f.db.close()}
})

test('v24 pizza sizes P M G GG EGG have atomic priced catalog, notes and immutable printed snapshots',()=>{
  const f=fixture()
  try{
    assert.ok(f.db.prepare('SELECT 1 FROM schema_migrations WHERE version=24').get())
    initializeSchema(f.db)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=24').get().n,1)
    const category=createFoodCategory(f.db,f.users.owner,f.companyId,
      {name:'Pizzas',idempotencyKey:key()}).category
    const sizes=['P','M','G','GG','EGG'].map((size,i)=>({size,priceCents:2000+i*1000}))
    const command={name:'Pizza Calabresa',categoryId:category.id,sizes,idempotencyKey:key()}
    const created=createFoodProduct(f.db,f.users.owner,f.companyId,command)
    assert.equal(created.products.length,5)
    assert.deepEqual(created.products.map(item=>item.size),['P','M','G','GG','EGG'])
    assert.deepEqual(createFoodProduct(f.db,f.users.owner,f.companyId,command),created)
    assert.equal(createFoodProduct(f.db,f.users.owner,f.companyId,
      {...command,sizes:[{size:'X',priceCents:1200}],idempotencyKey:key()}).error,'INVALID_PRODUCT')
    assert.equal(createFoodProduct(f.db,f.users.owner,f.companyId,
      {...command,sizes:[sizes[0],sizes[0]],idempotencyKey:key()}).error,'INVALID_PRODUCT')
    assert.equal(createFoodProduct(f.db,f.users.waiter,f.companyId,
      {...command,idempotencyKey:key()}).error,'FOOD_FORBIDDEN')
    const before=f.db.prepare('SELECT COUNT(*) AS n FROM food_products WHERE company_id=?').get(f.companyId).n
    assert.equal(createFoodProduct(f.db,f.users.owner,f.companyId,{
      name:'Pizza Calabresa',categoryId:category.id,
      sizes:[{size:'G',priceCents:1234},{size:'P',priceCents:5678}],idempotencyKey:key(),
    }).error,'PRODUCT_SIZE_EXISTS')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_products WHERE company_id=?').get(f.companyId).n,before)

    const snapshot=foodSnapshot(f.db,f.users.owner,f.companyId).snapshot
    assert.equal(snapshot.products.length,5)
    assert.equal(snapshot.products.find(item=>item.size==='EGG').name,'Pizza Calabresa · EGG')
    const courier=foodCourierOrderCatalog(f.db,f.users.courier,f.companyId).catalog
    assert.equal(courier.products.find(item=>item.size==='P').name,'Pizza Calabresa · P')
    const table=createFoodTable(f.db,f.users.owner,f.companyId,{number:22,idempotencyKey:key()}).table
    const check=open(f,table.id).check
    const g=created.products.find(item=>item.size==='G')
    const egg=created.products.find(item=>item.size==='EGG')
    const orderCommand={channel:'table',checkId:check.id,confirmed:true,idempotencyKey:key(),items:[
      {productId:g.id,quantity:2,note:'Sem cebola'},
      {productId:egg.id,quantity:1,note:'Borda recheada'},
    ]}
    const submitted=submitFoodOrder(f.db,f.users.owner,f.companyId,orderCommand)
    assert.equal(submitted.order.totalCents,2*4000+6000)
    assert.deepEqual(submitFoodOrder(f.db,f.users.owner,f.companyId,orderCommand),submitted)
    const history=readFoodCheckHistory(f.db,f.users.owner,f.companyId,check.id)
    assert.deepEqual(history.orders[0].items.map(item=>item.name),
      ['Pizza Calabresa · G','Pizza Calabresa · EGG'])
    assert.deepEqual(history.orders[0].items.map(item=>item.note),['Sem cebola','Borda recheada'])
    const receipt=printJobPayload(f.db,f.companyId,submitted.order.printJobId).receipt
    assert.deepEqual(receipt.items.map(item=>item.name),['Pizza Calabresa · G','Pizza Calabresa · EGG'])
    assert.equal(receipt.items[0].unit_price_cents,4000)
    assert.equal(f.db.prepare('PRAGMA foreign_key_check').all().length,0)
  }finally{f.db.close()}
})

test('individual order transfers are blocked once a kitchen print can have started',()=>{
  const f=fixture()
  try {
    const {product,table}=catalog(f)
    const from=open(f,table.id).check
    const targetTable=createFoodTable(f.db,f.users.owner,f.companyId,{number:66,idempotencyKey:key()}).table
    const to=open(f,targetTable.id).check
    const created=order(f,from.id,product.id).order
    const jobId=created.printJobId
    const claim=printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'claim',idempotencyKey:key()})
    assert.equal(claim.printJob.status,'claimed')
    assert.equal(moveFoodOrder(f.db,f.users.owner,f.companyId,created.id,{checkId:to.id,idempotencyKey:key()}).error,'CHECK_PRINTING')
    assert.equal(printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'start',idempotencyKey:key()}).printJob.started,true)
    assert.equal(moveFoodOrder(f.db,f.users.owner,f.companyId,created.id,{checkId:to.id,idempotencyKey:key()}).error,'CHECK_PRINTING')
    assert.equal(f.db.prepare('SELECT check_id FROM food_orders WHERE company_id=? AND id=?').get(f.companyId,created.id).check_id,from.id)
    printJobAction(f.db,f.users.owner,f.companyId,jobId,{action:'confirm',confirmed:true,idempotencyKey:key()})
    assert.equal(moveFoodOrder(f.db,f.users.owner,f.companyId,created.id,{checkId:to.id,idempotencyKey:key()}).error,'CHECK_PRINTING')
  }finally{f.db.close()}
})
