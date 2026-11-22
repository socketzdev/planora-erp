import { randomUUID } from 'node:crypto'
import { platformWriteAllowed } from '../store.mjs'
import { moveFoodCheck, moveFoodOrder, readFoodCheckHistory, readFoodSplitOptions, setFoodCheckShares } from '../food-check-service.mjs'
import { confirmFoodDeliveryReturn, reportFoodDeliveryFailure, saveFoodDeliveryZone } from '../food-delivery-service.mjs'
import { recordFoodProduction, recordFoodStockCount } from '../food-stock-service.mjs'
import { ApiError, readJson, requireSameOrigin, respond } from '../http.mjs'
import { requireUser, requireSuperadmin } from '../http-session.mjs'
import {
  advanceFoodOrder, assignFoodCourier, closeFoodCheck, completeFoodDelivery,
  createFoodCategory, createFoodProduct, createFoodTable, openFoodCheck, submitFoodOrder,
} from '../food-operations.mjs'
import { assignedFoodDeliveries, foodSnapshot, readFoodPrintPayload, readFoodPrintQueue, recentFoodEvents } from '../food-read.mjs'
import { configureFoodPrinter, printJobAction, setFoodPrintStation } from '../food-print.mjs'
import { openFoodShift, readFoodRegister, recordFoodPayment, voidFoodPayment, closeFoodShift, recordFoodCashMovement } from '../food-cashier.mjs'
import { foodAccess, scopedAdminFoodActor } from '../food-core.mjs'
import { createStockItem, adjustStock, setProductIngredient, readFoodInventory } from '../food-inventory.mjs'
import { readFoodReport } from '../food-reports.mjs'

// Staff membership is checked by every Food reader and mutation. The only
// alternative is an explicitly scoped Superadmin session validated below.
// Never trust the company, price, identity or role supplied by the client.
export async function handleFoodRoutes({req,res,config,db,path,requestUrl}) {
  const match=/^\/api\/tenants\/([a-f0-9-]{36})\/food(?:\/(.*))?$/i.exec(path)
  if (!match) return false
  const companyId=match[1], suffix=(match[2]??'').split('/').filter(Boolean)
  const method=req.method
  // Only this tenant's Food routes understand the explicit Admin Food scope.
  // Re-check platform identity, role, MFA and scope on EVERY request.
  // Other tenant routes never accept this delegation.
  const adminScope=req.headers['x-planora-admin-food']
  let adminActor=null
  if(adminScope!==undefined) {
    if(typeof adminScope!=='string' || adminScope.toLowerCase()!==companyId.toLowerCase())
      throw new ApiError(403,'ADMIN_FOOD_SCOPE_MISMATCH','O painel administrativo não corresponde à empresa selecionada.')
    adminActor=requireSuperadmin(db,req,config,method==='GET'?'read':'write')
    if(method!=='GET' && !platformWriteAllowed(db,adminActor.id,config.mode==='production',adminActor.sessionToken))
      throw new ApiError(403,'ADMIN_READ_ONLY','Seu cargo não permite alterar a operação desta empresa.')
  }
  const user=adminActor ? scopedAdminFoodActor(adminActor,companyId) : requireUser(db,req,config)
  function auditAdminAction(action){
    if(!adminActor)return
    db.prepare("INSERT INTO admin_audit(id,actor_id,entity_type,entity_id,event,details_json,created_at) VALUES(?,?,?,?,?,?,?)")
      .run(randomUUID(),adminActor.id,'company',companyId,'admin.food_operation',
        JSON.stringify({method,action}),Date.now())
  }

  if (method==='GET') {
    const query=requestUrl.searchParams
    let result
    if (suffix.length===1 && suffix[0]==='snapshot') result=foodSnapshot(db,user,companyId,query.get('ordersPage')??1)
    else if (suffix.length===1 && suffix[0]==='deliveries') result=assignedFoodDeliveries(db,user,companyId,query.get('tab')??'all',query.get('page')??1)
    else if (suffix.length===1 && suffix[0]==='logs') result=recentFoodEvents(db,user,companyId)
    else if (suffix.length===1 && suffix[0]==='register') result=readFoodRegister(db,user,companyId)
    else if (suffix.length===1 && suffix[0]==='inventory') result=readFoodInventory(db,user,companyId)
    else if (suffix.length===2 && suffix[0]==='reports')
      result=readFoodReport(db,user,companyId,Number(suffix[1]))
    else if (suffix.length===2 && suffix[0]==='fiscal' && suffix[1]==='status') {
      const scope=foodAccess(db,user,companyId,['owner','manager','cashier'])
      result=scope.error ? scope : {fiscal:{
        status:'not_connected',canIssue:false,realInvoiceIssued:false,
        supportedDocuments:[],credentialsConfigured:false,
        message:'Emissão fiscal desabilitada. Configure um provedor homologado antes de emitir NFC-e.'
      }}
    }
    else if (suffix.length===3 && suffix[0]==='checks' && suffix[2]==='shares')
      result=readFoodSplitOptions(db,user,companyId,suffix[1])
    else if (suffix.length===2 && suffix[0]==='checks')
      result=readFoodCheckHistory(db,user,companyId,suffix[1],query.get('page')??1)
    else if(suffix.length===1&&suffix[0]==='print-jobs')
      result=readFoodPrintQueue(db,user,companyId,query.get('station')??'all',query.get('review')??'0',query.get('page')??1)
    else if (suffix.length===2 && suffix[0]==='print-jobs')
      result=readFoodPrintPayload(db,user,companyId,suffix[1])
    else throw new ApiError(404,'NOT_FOUND','Recurso Food não encontrado.')
    if (result.error) throw new ApiError(result.status??400,result.error,'Operação não permitida.')
    if (adminActor && suffix.length===1 && suffix[0]==='snapshot') auditAdminAction('snapshot')
    respond(res,200,result)
    return true
  }

  if (method!=='POST' && method!=='PATCH') throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação indisponível.')
  requireSameOrigin(req,config)
  const body=await readJson(req)
  let result=null

  if(method==='POST' && suffix.length===2 && suffix[0]==='inventory' && suffix[1]==='batches'){
    result=recordFoodProduction(db,user,companyId,body)
  } else if(method==='POST' && suffix.length===4 && suffix[0]==='inventory' && suffix[1]==='items' && suffix[3]==='count'){
    result=recordFoodStockCount(db,user,companyId,suffix[2],body)
  } else if(method==='POST' && suffix.length===2 && suffix[0]==='delivery' && suffix[1]==='zones'){
    result=saveFoodDeliveryZone(db,user,companyId,body)
  } else if(method==='POST' && suffix.length===2 && suffix[0]==='inventory' && suffix[1]==='items'){
    result=createStockItem(db,user,companyId,body)
  } else if(method==='POST' && suffix.length===4 && suffix[0]==='inventory' && suffix[1]==='items' && suffix[3]==='adjust'){
    result=adjustStock(db,user,companyId,suffix[2],body)
  } else if(method==='POST' && suffix.length===2 && suffix[0]==='register') {
    if (suffix[1]==='shifts') result=openFoodShift(db,user,companyId,body)
    if (suffix[1]==='payments') result=recordFoodPayment(db,user,companyId,body)
    if (suffix[1]==='movements') result=recordFoodCashMovement(db,user,companyId,body)
  } else if (method==='POST' && suffix.length===1) {
    if (suffix[0]==='categories') result=createFoodCategory(db,user,companyId,body)
    if (suffix[0]==='products') result=createFoodProduct(db,user,companyId,body)
    if (suffix[0]==='tables') result=createFoodTable(db,user,companyId,body)
    if (suffix[0]==='checks') result=openFoodCheck(db,user,companyId,body)
    if (suffix[0]==='orders') result=submitFoodOrder(db,user,companyId,body)
  } else if (method==='PATCH') {
    if(suffix.length===3 && suffix[0]==='checks' && suffix[2]==='table')
      result=moveFoodCheck(db,user,companyId,suffix[1],body)
    if(suffix.length===3 && suffix[0]==='checks' && suffix[2]==='shares')
      result=setFoodCheckShares(db,user,companyId,suffix[1],body)
    if(suffix.length===3 && suffix[0]==='orders' && suffix[2]==='check')
      result=moveFoodOrder(db,user,companyId,suffix[1],body)
    if(suffix.length===3 && suffix[0]==='products' && suffix[2]==='print-station')
      result=setFoodPrintStation(db,user,companyId,suffix[1],body)
    if(suffix.length===3 && suffix[0]==='deliveries' && suffix[2]==='fail')
      result=reportFoodDeliveryFailure(db,user,companyId,suffix[1],body)
    if(suffix.length===3 && suffix[0]==='deliveries' && suffix[2]==='return')
      result=confirmFoodDeliveryReturn(db,user,companyId,suffix[1],body)
    if(suffix.length===4 && suffix[0]==='inventory' && suffix[1]==='products' && suffix[3]==='ingredient')
      result=setProductIngredient(db,user,companyId,suffix[2],body)
    if (suffix.length===4 && suffix[0]==='register' && suffix[1]==='shifts' && suffix[3]==='close')
      result=closeFoodShift(db,user,companyId,suffix[2],body)
    if (suffix.length===4 && suffix[0]==='register' && suffix[1]==='payments' && suffix[3]==='void')
      result=voidFoodPayment(db,user,companyId,suffix[2],body)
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
      CHECK_HAS_SHARES:'Remova a divisão da conta antes de alterar os pedidos.',
      CHECK_PRINTING:'A impressão já foi iniciada. Confira o resultado antes de transferir.',
      INVALID_CHECK_SPLIT:'Distribua todas as unidades exatamente uma vez e confira os participantes.',
      PAYMENT_SHARE_REQUIRED:'Selecione uma parte válida da conta dividida.',
      PAYMENT_EXCEEDS_SHARE:'Este valor excede o saldo da parte selecionada.',
      DELIVERY_ZONE_EXISTS:'Já existe um bairro com este nome.',
      DELIVERY_ZONE_REQUIRED:'Selecione um bairro de entrega.',
      DELIVERY_ZONE_UNAVAILABLE:'O bairro selecionado foi desativado. Atualize os pedidos.',
      DELIVERY_FEE_CHANGED:'A taxa mudou. Atualize os pedidos e revise o valor.',
      DELIVERY_RETURN_NOT_PENDING:'Esta entrega não tem retorno pendente.',
      INVALID_STOCK_BATCH:'Confira o rendimento, os ingredientes e a identificação do lote.',
      STOCK_COUNT_STALE:'O saldo mudou desde a contagem. Atualize o estoque e confira os valores.',
      INVALID_FOOD_PAGE:'Confira a página ou a lista de entregas solicitada.',
      FOOD_LICENSE_REQUIRED:'A licença da empresa não permite novas operações.',
      TABLE_OCCUPIED:'A mesa já tem uma comanda aberta. Atualize antes de continuar.',
      CHECK_NOT_OPEN:'A comanda não está aberta. Atualize os dados.',
      IDEMPOTENCY_CONFLICT:'Esta operação já foi usada com conteúdo diferente.',
      PRODUCT_UNAVAILABLE:'Um item não está mais disponível. Revise o pedido.',
      PRINT_JOB_NOT_QUEUED:'Essa comanda já foi retirada para impressão.',
      PRINT_ALREADY_STARTED:'A impressão deste trabalho já foi iniciada. Confira a via ou solicite revisão.',
      PRINT_NOT_STARTED:'Abra a impressão autorizada antes de confirmar o papel.',
      PRINT_JOB_NOT_CLAIMED:'A impressão não está reservada para esta sessão.',
      COURIER_REQUIRED:'Atribua um entregador ativo antes de despachar.',
      COURIER_NOT_FOUND:'O entregador selecionado não faz parte da equipe de entregas.',
      DELIVERY_ALREADY_DISPATCHED:'A entrega ainda tem um entregador ativo ou já foi encerrada.',
      DELIVERY_NOT_DISPATCHED:'A entrega ainda não foi despachada.',
      CASH_SHIFT_REQUIRED:'Abra um turno de caixa para registrar pagamentos.',
      CASH_SHIFT_ALREADY_OPEN:'Já existe um turno de caixa aberto para este restaurante.',
      CASH_SHIFT_ALREADY_CLOSED:'Este turno de caixa já foi encerrado.',
      CASH_SHIFT_OWNER_REQUIRED:'Somente o operador que abriu este turno ou a gerência pode encerrá-lo.',
      PAYMENT_EXCEEDS_BALANCE:'O valor informado ultrapassa o saldo da comanda.',
      PAYMENT_TARGET_CLOSED:'Esta conta não aceita novos lançamentos.',
      CHECK_PAYMENT_PENDING:'A mesa ainda tem saldo a receber. Confira o caixa antes de encerrar.',
      CHECK_HAS_PAYMENTS:'Já existem pagamentos nesta comanda. Não é possível acrescentar pedidos sem revisão.',
      ORDER_HAS_PAYMENTS:'Há pagamentos lançados neste pedido. Revise os lançamentos com a gerência antes de cancelar.',
      PAYMENT_SHIFT_CLOSED:'O turno foi encerrado. Não é possível alterar lançamentos antigos.',
      PAYMENT_ALREADY_VOIDED:'Este lançamento já foi estornado administrativamente.',
      INSUFFICIENT_CASH:'Esta saída ultrapassa o dinheiro registrado no caixa.',
      INSUFFICIENT_CASH_TO_VOID:'Há uma retirada de dinheiro já registrada. Reponha o valor no caixa antes de anular esse recebimento.',
      PRINT_ACK_FORBIDDEN:'Só o operador que retirou a comanda para impressão ou um gerente pode confirmá-la.',
      PRINT_ACK_NOT_AVAILABLE:'Este trabalho não está marcado como impressão incerta.',
      PRINT_REVIEW_NOT_NEEDED:'A impressão ainda não venceu ou já foi revisada.',
      INSUFFICIENT_STOCK:'Estoque insuficiente para um ou mais ingredientes. Atualize o cardápio e revise o pedido.',
      STOCK_ITEM_EXISTS:'Este ingrediente já está cadastrado.',
      STOCK_ITEM_NOT_FOUND:'Ingrediente não encontrado neste restaurante.',
      INVALID_STOCK_ADJUSTMENT:'Confira a quantidade e informe um motivo válido.',
      STOCK_LIMIT_REACHED:'Quantidade acima do limite permitido.',
      PRODUCT_NOT_FOUND:'Produto não encontrado neste restaurante.',
    }
    throw new ApiError(result.status??400,result.error,messages[result.error]??'Não foi possível concluir a operação Food.')
  }
  if(adminActor) auditAdminAction(suffix.join('/'))
  respond(res,method==='POST'?201:200,result)
  return true
}
