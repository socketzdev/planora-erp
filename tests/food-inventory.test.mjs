import test from 'node:test'
import { recordFoodProduction, recordFoodStockCount } from '../server/food-stock-service.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createCompany } from '../server/admin.mjs'
import { createSession } from '../server/store.mjs'
import { createFoodCategory, createFoodProduct, createFoodTable, openFoodCheck, submitFoodOrder, advanceFoodOrder } from '../server/food-operations.mjs'
import { createStockItem, adjustStock, setProductIngredient, readFoodInventory } from '../server/food-inventory.mjs'
import { foodSnapshot } from '../server/food-read.mjs'
import { readFoodReport } from '../server/food-reports.mjs'
import { openFoodShift, recordFoodPayment, voidFoodPayment } from '../server/food-cashier.mjs'

const uid=()=>randomUUID()
const cmd=(fields={})=>({...fields,idempotencyKey:uid()})
function fixture(){
  const db=openDatabase(':memory:'),now=Date.now()
  const ids={admin:uid(),owner:uid(),waiter:uid(),outsider:uid()}
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for(const [name,id] of Object.entries(ids))insert.run(id,name+'@inventory.test','unused',name==='admin'?'superadmin':'user',now,now)
  const companyId=createCompany(db,{id:ids.admin},{name:'Restaurante Ingredientes'}).company.id
  const otherId=createCompany(db,{id:ids.admin},{name:'Outro Restaurante'}).company.id
  for(const role of ['owner','waiter'])
    db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
      .run(companyId,ids[role],role==='owner'?'owner':'member',role,now)
  const plan=db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get()
  db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
    .run(companyId,plan.id,now+7*86400000,now,now)
  const user=Object.fromEntries(Object.entries(ids).map(([name,id])=>[name,{id,sessionToken:createSession(db,id)}]))
  const category=createFoodCategory(db,user.owner,companyId,cmd({name:'Pratos'})).category
  const product=createFoodProduct(db,user.owner,companyId,cmd({name:'Prato feito',categoryId:category.id,priceCents:2500})).product
  const table=createFoodTable(db,user.owner,companyId,cmd({number:10})).table
  const check=openFoodCheck(db,user.waiter,companyId,cmd({checkId:uid(),tableId:table.id,guestName:'Marina'})).check
  return {db,ids,user,companyId,otherId,category,product,table,check}
}
function addIngredient(f,name,quantity,minimum=0){
  const item=createStockItem(f.db,f.user.owner,f.companyId,cmd({name,unit:'g',minimumQuantity:minimum})).item
  if(quantity)adjustStock(f.db,f.user.owner,f.companyId,item.id,cmd({delta:quantity,reason:'purchase',note:'Compra recebida'}))
  return item
}
function order(f,quantity=1,productId=f.product.id){
  return submitFoodOrder(f.db,f.user.waiter,f.companyId,cmd({
    checkId:f.check.id,channel:'table',items:[{productId,quantity}],confirmed:true
  }))
}

test('migration v20, tenant RBAC and stock item idempotency',()=>{
  const f=fixture()
  try{
    assert.ok(f.db.prepare('SELECT 1 FROM schema_migrations WHERE version=20').get())
    assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[])
    assert.equal(readFoodInventory(f.db,f.user.outsider,f.companyId).error,'TENANT_NOT_FOUND')
    assert.equal(readFoodInventory(f.db,f.user.waiter,f.companyId).error,'FOOD_FORBIDDEN')
    assert.equal(createStockItem(f.db,f.user.waiter,f.companyId,cmd({name:'Arroz',unit:'g',minimumQuantity:10})).error,'FOOD_FORBIDDEN')
    const create=cmd({name:'Arroz',unit:'g',minimumQuantity:50})
    const first=createStockItem(f.db,f.user.owner,f.companyId,create)
    assert.equal(first.item.unit,'g')
    assert.equal(first.item.quantity,0)
    assert.deepEqual(createStockItem(f.db,f.user.owner,f.companyId,create),first)
    assert.equal(createStockItem(f.db,f.user.owner,f.companyId,{...create,name:'Feijão'}).error,'IDEMPOTENCY_CONFLICT')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_stock_items WHERE company_id=?').get(f.companyId).n,1)
  }finally{f.db.close()}
})

test('a guarded manual adjustment preserves a trustworthy integer stock ledger',()=>{
  const f=fixture()
  try{
    const item=addIngredient(f,'Arroz',100,20)
    const request=cmd({delta:-30,reason:'waste',note:'Avaria identificada'})
    const first=adjustStock(f.db,f.user.owner,f.companyId,item.id,request)
    assert.equal(first.item.quantity,70)
    assert.deepEqual(adjustStock(f.db,f.user.owner,f.companyId,item.id,request),first)
    assert.equal(adjustStock(f.db,f.user.owner,f.companyId,item.id,cmd({delta:-71,reason:'waste',note:'Avaria'})).error,'INSUFFICIENT_STOCK')
    assert.equal(adjustStock(f.db,f.user.owner,f.companyId,item.id,cmd({delta:1.2,reason:'purchase',note:'Compra'})).error,'INVALID_STOCK_ADJUSTMENT')
    const snapshot=readFoodInventory(f.db,f.user.owner,f.companyId).inventory
    assert.equal(snapshot.items[0].quantity,70)
    assert.equal(snapshot.movements.filter(x=>x.stockItemId===item.id).length,2)
  }finally{f.db.close()}
})

test('recipe reserves multiple ingredients atomically when an order is confirmed',()=>{
  const f=fixture()
  try{
    const rice=addIngredient(f,'Arroz',1200,200)
    const bean=addIngredient(f,'Feijão',500,50)
    assert.equal(setProductIngredient(f.db,f.user.waiter,f.companyId,f.product.id,cmd({stockItemId:rice.id,quantityPerUnit:200})).error,'FOOD_FORBIDDEN')
    const recipe=cmd({stockItemId:rice.id,quantityPerUnit:200})
    const saved=setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,recipe)
    assert.equal(saved.recipe.quantityPerUnit,200)
    assert.deepEqual(setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,recipe),saved)
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,cmd({stockItemId:bean.id,quantityPerUnit:80}))
    const accepted=order(f,2)
    assert.equal(accepted.order.totalCents,5000)
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items.find(x=>x.id===rice.id).quantity,800)
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items.find(x=>x.id===bean.id).quantity,340)
    const consumed=f.db.prepare('SELECT stock_item_id,quantity FROM food_order_consumptions WHERE company_id=? AND order_id=? ORDER BY stock_item_id')
      .all(f.companyId,accepted.order.id)
    assert.equal(consumed.length,2)
    assert.equal(consumed.reduce((sum,row)=>sum+row.quantity,0),560)
  }finally{f.db.close()}
})

test('two different products sharing one ingredient cannot oversell combined stock',()=>{
  const f=fixture()
  try{
    const rice=addIngredient(f,'Arroz',100)
    const second=createFoodProduct(f.db,f.user.owner,f.companyId,
      cmd({name:'Arroz extra',categoryId:f.category.id,priceCents:600})).product
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,
      cmd({stockItemId:rice.id,quantityPerUnit:60}))
    setProductIngredient(f.db,f.user.owner,f.companyId,second.id,
      cmd({stockItemId:rice.id,quantityPerUnit:60}))
    const payload=cmd({channel:'table',checkId:f.check.id,confirmed:true,
      items:[{productId:f.product.id,quantity:1},{productId:second.id,quantity:1}]})
    assert.equal(submitFoodOrder(f.db,f.user.waiter,f.companyId,payload).error,'INSUFFICIENT_STOCK')
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items[0].quantity,100)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_orders WHERE company_id=?').get(f.companyId).n,0)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_print_jobs WHERE company_id=?').get(f.companyId).n,0)
  } finally {f.db.close()}
})

test('out-of-stock order is denied without creating orders, paper or partial consumption',()=>{
  const f=fixture()
  try{
    const rice=addIngredient(f,'Arroz',100,30)
    const bean=addIngredient(f,'Feijão',500,50)
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,cmd({stockItemId:rice.id,quantityPerUnit:120}))
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,cmd({stockItemId:bean.id,quantityPerUnit:80}))
    assert.equal(foodSnapshot(f.db,f.user.waiter,f.companyId).snapshot.products[0].stockAvailable,0)
    const rejected=order(f,1)
    assert.equal(rejected.error,'INSUFFICIENT_STOCK')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_orders WHERE company_id=?').get(f.companyId).n,0)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_print_jobs WHERE company_id=?').get(f.companyId).n,0)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_order_consumptions WHERE company_id=?').get(f.companyId).n,0)
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items.find(x=>x.id===rice.id).quantity,100)
    const refill=adjustStock(f.db,f.user.owner,f.companyId,rice.id,cmd({delta:300,reason:'purchase',note:'Reposição'}))
    assert.equal(refill.item.quantity,400)
    assert.equal(foodSnapshot(f.db,f.user.waiter,f.companyId).snapshot.products[0].stockAvailable,1)
    assert.ok(order(f,1).order)
  }finally{f.db.close()}
})

test('a repeated confirmed order does not reserve ingredients or create a second print job',()=>{
  const f=fixture()
  try {
    const rice=addIngredient(f,'Arroz',100)
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,cmd({stockItemId:rice.id,quantityPerUnit:100}))
    const payload=cmd({checkId:f.check.id,channel:'table',items:[{productId:f.product.id,quantity:1}],confirmed:true})
    const accepted=submitFoodOrder(f.db,f.user.waiter,f.companyId,payload)
    assert.ok(accepted.order)
    assert.deepEqual(submitFoodOrder(f.db,f.user.waiter,f.companyId,payload),accepted)
    assert.equal(order(f,1).error,'INSUFFICIENT_STOCK')
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_orders WHERE company_id=?').get(f.companyId).n,1)
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM food_print_jobs WHERE company_id=?').get(f.companyId).n,1)
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items[0].quantity,0)
    const cancellation=cmd({status:'cancelled'})
    const reversed=advanceFoodOrder(f.db,f.user.owner,f.companyId,accepted.order.id,cancellation)
    assert.equal(reversed.order.status,'cancelled')
    assert.deepEqual(advanceFoodOrder(f.db,f.user.owner,f.companyId,accepted.order.id,cancellation),reversed)
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items[0].quantity,100)
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM food_stock_movements WHERE company_id=? AND reason='cancel_return'").get(f.companyId).n,1)
  } finally {f.db.close()}
})

test('cancelled order restores the ORIGINAL recipe snapshot, not edited recipe',()=>{
  const f=fixture()
  try{
    const rice=addIngredient(f,'Arroz',1000)
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,cmd({stockItemId:rice.id,quantityPerUnit:100}))
    const accepted=order(f,2)
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items[0].quantity,800)
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,cmd({stockItemId:rice.id,quantityPerUnit:400}))
    const cancelled=advanceFoodOrder(f.db,f.user.owner,f.companyId,accepted.order.id,cmd({status:'cancelled'}))
    assert.equal(cancelled.order.status,'cancelled')
    const inventory=readFoodInventory(f.db,f.user.owner,f.companyId).inventory
    assert.equal(inventory.items[0].quantity,1000)
    assert.equal(inventory.movements.filter(x=>x.reason==='cancel_return').length,1)
    assert.equal(advanceFoodOrder(f.db,f.user.owner,f.companyId,accepted.order.id,cmd({status:'cancelled'})).error,'INVALID_ORDER_TRANSITION')
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items[0].quantity,1000)
  }finally{f.db.close()}
})

test('cancelling after preparation starts does not invent physically reusable stock',()=>{
  const f=fixture()
  try {
    const rice=addIngredient(f,'Arroz',500)
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,
      cmd({stockItemId:rice.id,quantityPerUnit:200}))
    const accepted=order(f,2).order
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items[0].quantity,100)
    assert.equal(advanceFoodOrder(f.db,f.user.owner,f.companyId,accepted.id,
      cmd({status:'preparing'})).order.status,'preparing')
    assert.equal(advanceFoodOrder(f.db,f.user.owner,f.companyId,accepted.id,
      cmd({status:'cancelled'})).order.status,'cancelled')
    assert.equal(readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items[0].quantity,100)
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM food_stock_movements WHERE company_id=? AND reason='cancel_return'").get(f.companyId).n,0)
    const log=f.db.prepare("SELECT COUNT(*) AS n FROM food_events WHERE company_id=? AND event='inventory.cancelled_after_preparation'")
      .get(f.companyId)
    assert.equal(log.n,1)
  } finally {f.db.close()}
})

test('reports distinguish order value from manually attested and later voided payments',()=>{
  const f=fixture()
  try {
    const product=f.product
    const created=order(f,1,product.id).order
    assert.equal(created.totalCents,2500)
    openFoodShift(f.db,f.user.owner,f.companyId,cmd({openingCashCents:0}))
    const payment=recordFoodPayment(f.db,f.user.owner,f.companyId,cmd({
      targetType:'check',targetId:f.check.id,amountCents:1500,
      method:'pix',externalReference:'Conferido no banco pelo caixa',confirmed:true
    })).payment
    const initial=readFoodReport(f.db,f.user.owner,f.companyId,7).report
    assert.equal(initial.orders.totalCents,2500)
    assert.equal(initial.payments.totalCents,1500)
    assert.equal(initial.payments.byMethod.pix,1500)
    assert.equal(initial.payments.byMethod.cash,0)
    assert.equal(initial.payments.verification,'manual_operator_attestation')
    assert.equal(voidFoodPayment(f.db,f.user.owner,f.companyId,payment.id,
      cmd({confirmed:true,reason:'Lançamento equivocado'})).payment.status,'voided')
    const after=readFoodReport(f.db,f.user.owner,f.companyId,7).report
    assert.equal(after.orders.totalCents,2500)
    assert.equal(after.payments.totalCents,0)
  } finally {f.db.close()}
})

test('inventory and rolling operational reports never leak between restaurants',()=>{
  const f=fixture()
  try{
    const rice=addIngredient(f,'Arroz',1000,900)
    setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,cmd({stockItemId:rice.id,quantityPerUnit:150}))
    const accepted=order(f,1)
    const report=readFoodReport(f.db,f.user.owner,f.companyId,7)
    assert.equal(report.report.periodDays,7)
    assert.equal(report.report.orders.accepted,1)
    assert.equal(report.report.orders.totalCents,2500)
    assert.equal(report.report.payments.totalCents,0)
    assert.equal(report.report.payments.verification,'manual_operator_attestation')
    assert.equal(report.report.popularItems[0].quantity,1)
    assert.equal(report.report.stock.lowCount,1)
    assert.equal(readFoodReport(f.db,f.user.waiter,f.companyId,7).error,'FOOD_FORBIDDEN')
    assert.equal(readFoodReport(f.db,f.user.owner,f.otherId,7).error,'TENANT_NOT_FOUND')
    assert.equal(readFoodReport(f.db,f.user.owner,f.companyId,5).error,'INVALID_REPORT_PERIOD')
    assert.equal(accepted.order.status,'confirmed')
  }finally{f.db.close()}
})

test('production and physical stock counts are balanced, idempotent and reject stale inventory',()=>{
  const f=fixture()
  try {
    const raw=addIngredient(f,'Tomate',600)
    const produced=addIngredient(f,'Molho preparado',0)
    const batch=cmd({outputId:produced.id,quantity:400,ingredients:[{id:raw.id,quantity:500}],note:'Panela da manhã'})
    const first=recordFoodProduction(f.db,f.user.owner,f.companyId,batch)
    assert.ok(first.batch)
    assert.deepEqual(recordFoodProduction(f.db,f.user.owner,f.companyId,batch),first)
    assert.equal(recordFoodProduction(f.db,f.user.owner,f.companyId,{...batch,idempotencyKey:uid()}).error,'INSUFFICIENT_STOCK')
    assert.ok(setProductIngredient(f.db,f.user.owner,f.companyId,f.product.id,
      cmd({stockItemId:produced.id,quantityPerUnit:30})).recipe)
    assert.ok(order(f).order)
    const get=(id)=>readFoodInventory(f.db,f.user.owner,f.companyId).inventory.items.find(item=>item.id===id)
    assert.equal(get(raw.id).quantity,100)
    assert.equal(get(produced.id).quantity,370)
    assert.equal(get(produced.id).salesConsumption7d,30)
    assert.equal(recordFoodStockCount(f.db,f.user.owner,f.companyId,produced.id,
      cmd({expected:400,counted:350,note:'Conferência de turno'})).error,'STOCK_COUNT_STALE')
    const result=recordFoodStockCount(f.db,f.user.owner,f.companyId,produced.id,
      cmd({expected:370,counted:350,note:'Conferência de turno'}))
    assert.equal(result.count.delta,-20)
    assert.equal(get(produced.id).quantity,350)
  }finally{f.db.close()}
})
