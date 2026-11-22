import { randomUUID } from 'node:crypto'
import { cleanText, failure, foodAccess, foodEvent, foodWrite, isBody, MANAGERS } from './food-core.mjs'

const categories=['supplies','rent','staff','utilities','other']

export function readFoodExpenses(db,user,companyId,days=30,now=Date.now()){
  const scope=foodAccess(db,user,companyId,MANAGERS)
  if(scope.error)return scope
  if(![7,30].includes(days))return failure('INVALID_EXPENSE_PERIOD')
  const since=now-days*86400000
  const amounts=db.prepare(
    'SELECT category,COALESCE(SUM(amount_cents),0) AS amountCents FROM food_expenses'+
    ' WHERE company_id=? AND occurred_at>=? AND occurred_at<=? GROUP BY category'
  ).all(companyId,since,now)
  const totalCents=amounts.reduce((total,row)=>total+row.amountCents,0)
  const items=db.prepare(
    'SELECT id,description,category,amount_cents AS amountCents,occurred_at AS occurredAt'+
    ' FROM food_expenses WHERE company_id=? AND occurred_at>=? AND occurred_at<=?'+
    ' ORDER BY occurred_at DESC,id DESC LIMIT 20'
  ).all(companyId,since,now)
  return {expenses:{totalCents,byCategory:Object.fromEntries(categories.map(category=>[
    category,amounts.find(row=>row.category===category)?.amountCents??0
  ])),items,recording:'manual_operator_attestation'}}
}

export function recordFoodExpense(db,actor,companyId,body){
  if(!isBody(body,['idempotencyKey','description','category','amountCents'],['idempotencyKey','description','category','amountCents']) ||
     !cleanText(body.description,120,3)||!categories.includes(body.category)||
     !Number.isSafeInteger(body.amountCents)||body.amountCents<1||body.amountCents>100000000)
    return failure('INVALID_EXPENSE')
  return foodWrite(db,actor,companyId,MANAGERS,'expense.create',body,({actorId,companyId,now})=>{
    const id=randomUUID()
    const expense={id,description:cleanText(body.description,120,3),
      category:body.category,amountCents:body.amountCents,occurredAt:now}
    db.prepare('INSERT INTO food_expenses(company_id,id,description,category,amount_cents,occurred_at,recorded_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(companyId,id,expense.description,expense.category,expense.amountCents,now,actorId,now)
    foodEvent(db,companyId,actorId,'expense.recorded',id,
      {category:expense.category,amountCents:expense.amountCents},now)
    return {expense}
  })
}
