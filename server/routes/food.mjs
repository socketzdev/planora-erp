import { ApiError, readJson, requireSameOrigin, respond } from '../http.mjs'
import { requireUser } from '../http-session.mjs'
import {
  advanceFoodOrder, assignFoodCourier, closeFoodCheck, completeFoodDelivery,
  createFoodCategory, createFoodProduct, createFoodTable, openFoodCheck, submitFoodOrder,
} from '../food-operations.mjs'
import { assignedFoodDeliveries, foodSnapshot, readFoodPrintPayload, recentFoodEvents } from '../food-read.mjs'
import { configureFoodPrinter, printJobAction } from '../food-print.mjs'

// Authentication and tenant membership are checked by every reader and every
// mutation; never trust the company, price, user or role supplied by the client.
export async function handleFoodRoutes({req,res,config,db,path}) {
  const match=/^\/api\/tenants\/([a-f0-9-]{36})\/food(?:\/(.*))?$/i.exec(path)
  if (!match) return false
  const companyId=match[1], suffix=(match[2]??'').split('/').filter(Boolean)
  const user=requireUser(db,req,config)
  const method=req.method

  if (method==='GET') {
    let result
    if (suffix.length===1 && suffix[0]==='snapshot') result=foodSnapshot(db,user,companyId)
    else if (suffix.length===1 && suffix[0]==='deliveries') result=assignedFoodDeliveries(db,user,companyId)
    else if (suffix.length===1 && suffix[0]==='logs') result=recentFoodEvents(db,user,companyId)
    else if (suffix.length===2 && suffix[0]==='print-jobs')
      result=readFoodPrintPayload(db,user,companyId,suffix[1])
    else throw new ApiError(404,'NOT_FOUND','Recurso Food não encontrado.')
    if (result.error) throw new ApiError(result.status??400,result.error,'Operação não permitida.')
    respond(res,200,result)
    return true
  }

  if (method!=='POST' && method!=='PATCH') throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação indisponível.')
  requireSameOrigin(req,config)
  const body=await readJson(req)
  let result=null

  if (method==='POST' && suffix.length===1) {
    if (suffix[0]==='categories') result=createFoodCategory(db,user,companyId,body)
    if (suffix[0]==='products') result=createFoodProduct(db,user,companyId,body)
    if (suffix[0]==='tables') result=createFoodTable(db,user,companyId,body)
    if (suffix[0]==='checks') result=openFoodCheck(db,user,companyId,body)
    if (suffix[0]==='orders') result=submitFoodOrder(db,user,companyId,body)
  } else if (method==='PATCH') {
    if (suffix.length===3 && suffix[0]==='orders' && suffix[2]==='status')
      result=advanceFoodOrder(db,user,companyId,suffix[1],body)
    if (suffix.length===3 && suffix[0]==='orders' && suffix[2]==='courier')
      result=assignFoodCourier(db,user,companyId,suffix[1],body)
    if (suffix.length===3 && suffix[0]==='deliveries' && suffix[2]==='complete')
      result=completeFoodDelivery(db,user,companyId,suffix[1],body)
    if (suffix.length===3 && suffix[0]==='checks' && suffix[2]==='close')
      result=closeFoodCheck(db,user,companyId,suffix[1],body)
    if (suffix.length===2 && suffix[0]==='print-jobs')
      result=printJobAction(db,user,companyId,suffix[1],body)
    if (suffix.length===1 && suffix[0]==='printer')
      result=configureFoodPrinter(db,user,companyId,body)
  }
  if (!result) throw new ApiError(404,'NOT_FOUND','Recurso Food não encontrado.')
  if (result.error) {
    const messages={
      FOOD_LICENSE_REQUIRED:'A licença da empresa não permite novas operações.',
      TABLE_OCCUPIED:'A mesa já tem uma comanda aberta. Atualize antes de continuar.',
      CHECK_NOT_OPEN:'A comanda não está aberta. Atualize os dados.',
      IDEMPOTENCY_CONFLICT:'Esta operação já foi usada com conteúdo diferente.',
      PRODUCT_UNAVAILABLE:'Um item não está mais disponível. Revise o pedido.',
      PRINT_JOB_NOT_QUEUED:'Essa comanda já foi retirada para impressão.',
      PRINT_JOB_NOT_CLAIMED:'A impressão não está reservada para esta sessão.',
      DELIVERY_NOT_DISPATCHED:'A entrega ainda não foi despachada.',
    }
    throw new ApiError(result.status??400,result.error,messages[result.error]??'Não foi possível concluir a operação Food.')
  }
  respond(res,method==='POST'?201:200,result)
  return true
}
