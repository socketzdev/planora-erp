import { failure, foodEvent, foodWrite, isBody, MANAGERS, PRINT_OPERATORS, UUID } from './food-core.mjs'

// A browser print dialog does not provide trustworthy physical-delivery receipts.
// Claiming and manual confirmation are separate audited actions. Expired leases
// become UNCERTAIN, never silently requeued: automatic retry could print twice.
export function printJobAction(db,actor,companyId,jobId,body) {
  if (!UUID.test(jobId) || !isBody(body,['idempotencyKey','action','confirmed'],['idempotencyKey','action']) ||
      !['claim','start','confirm','fail','retry','review','acknowledge'].includes(body.action) ||
      (['confirm','retry','acknowledge'].includes(body.action) && body.confirmed!==true) ||
      (body.confirmed!==undefined && typeof body.confirmed!=='boolean'))
    return failure('INVALID_PRINT_ACTION')
  const roles=body.action==='retry' ? MANAGERS : PRINT_OPERATORS
  // A prior acknowledgement cannot authorize a second physical print.
  const replayError=body.action==='start' ? 'PRINT_ALREADY_STARTED' : null
  return foodWrite(db,actor,companyId,roles,'print.action:'+jobId,body,({companyId,actorId,role,now}) => {
    const job=db.prepare('SELECT j.*,o.status AS order_status FROM food_print_jobs j JOIN food_orders o ON o.company_id=j.company_id AND o.id=j.order_id WHERE j.company_id=? AND j.id=?').get(companyId,jobId)
    if (!job) return failure('PRINT_JOB_NOT_FOUND',404)
    if (job.status==='claimed' && job.lease_until < now && body.action!=='retry') {
      db.prepare("UPDATE food_print_jobs SET status='uncertain',updated_at=?,last_error='CLAIM_EXPIRED' WHERE company_id=? AND id=?")
        .run(now,companyId,jobId)
      foodEvent(db,companyId,actorId,'print.uncertain',jobId,{reason:'CLAIM_EXPIRED'},now)
      return {printJob:{id:jobId,status:'uncertain',requiresReview:true}}
    }
    if (body.action==='review') return failure('PRINT_REVIEW_NOT_NEEDED',409)
    // A lease may expire after paper physically came out. A human can
    // acknowledge the uncertain paper instead of triggering duplicate output.
    if (body.action==='acknowledge') {
      if (job.status!=='uncertain') return failure('PRINT_ACK_NOT_AVAILABLE',409)
      if (job.claimed_by!==actorId && !MANAGERS.includes(role))
        return failure('PRINT_ACK_FORBIDDEN',403)
      db.prepare("UPDATE food_print_jobs SET status='confirmed',confirmed_at=?,updated_at=?,lease_until=NULL,last_error=NULL WHERE company_id=? AND id=?")
        .run(now,now,companyId,jobId)
      foodEvent(db,companyId,actorId,'print.uncertain_acknowledged_manually',jobId,
        {physicalPaperConfirmedByHuman:true,attempts:job.attempts},now)
      return {printJob:{id:jobId,status:'confirmed',manualUncertainReview:true}}
    }
    if (body.action==='claim') {
      if (job.order_status==='cancelled') return failure('ORDER_CANCELLED',409)
      if (job.status!=='queued') return failure('PRINT_JOB_NOT_QUEUED',409)
      db.prepare("UPDATE food_print_jobs SET status='claimed',attempts=attempts+1,started_at=NULL,claimed_by=?,lease_until=?,last_error=NULL,updated_at=? WHERE company_id=? AND id=?")
        .run(actorId,now+120000,now,companyId,jobId)
      foodEvent(db,companyId,actorId,'print.claimed',jobId,{attempt:job.attempts+1},now)
      return {printJob:{id:jobId,status:'claimed',attempts:job.attempts+1,leaseUntil:now+120000}}
    }
    if (body.action==='start') {
      if (job.order_status==='cancelled') return failure('ORDER_CANCELLED',409)
      if (job.status!=='claimed' || job.claimed_by!==actorId) return failure('PRINT_JOB_NOT_CLAIMED',409)
      if (job.started_at!==null) return failure('PRINT_ALREADY_STARTED',409)
      db.prepare('UPDATE food_print_jobs SET started_at=?,updated_at=? WHERE company_id=? AND id=?')
        .run(now,now,companyId,jobId)
      foodEvent(db,companyId,actorId,'print.started',jobId,{attempt:job.attempts},now)
      return {printJob:{id:jobId,status:'claimed',started:true},receipt:printJobPayload(db,companyId,jobId,actorId).receipt}
    }
    if (body.action==='confirm') {
      if (job.status!=='claimed' || job.claimed_by!==actorId) return failure('PRINT_JOB_NOT_CLAIMED',409)
      if (job.started_at===null) return failure('PRINT_NOT_STARTED',409)
      db.prepare("UPDATE food_print_jobs SET status='confirmed',updated_at=?,confirmed_at=?,lease_until=NULL WHERE company_id=? AND id=?")
        .run(now,now,companyId,jobId)
      foodEvent(db,companyId,actorId,'print.confirmed_manually',jobId,{attempts:job.attempts},now)
      return {printJob:{id:jobId,status:'confirmed',verifiedByHuman:true}}
    }
    if (body.action==='fail') {
      if (job.status!=='claimed' || job.claimed_by!==actorId) return failure('PRINT_JOB_NOT_CLAIMED',409)
      db.prepare("UPDATE food_print_jobs SET status='failed',last_error='OPERATOR_REPORTED_FAILURE',updated_at=?,lease_until=NULL WHERE company_id=? AND id=?")
        .run(now,companyId,jobId)
      foodEvent(db,companyId,actorId,'print.failed',jobId,{attempts:job.attempts},now)
      return {printJob:{id:jobId,status:'failed'}}
    }
    if (job.order_status==='cancelled') return failure('ORDER_CANCELLED',409)
    if (!['failed','uncertain'].includes(job.status) ||
        job.claimed_by===actorId && job.status==='claimed')
      return failure('PRINT_RETRY_NOT_ALLOWED',409)
    db.prepare("UPDATE food_print_jobs SET status='queued',started_at=NULL,claimed_by=NULL,lease_until=NULL,last_error=NULL,updated_at=? WHERE company_id=? AND id=?")
      .run(now,companyId,jobId)
    foodEvent(db,companyId,actorId,'print.retry_authorized',jobId,
      {previousStatus:job.status,duplicatePaperPossible:true},now)
    return {printJob:{id:jobId,status:'queued'}}
  },replayError)
}

export function configureFoodPrinter(db,actor,companyId,body) {
  if (!isBody(body,['idempotencyKey','paperWidthMm'],['idempotencyKey','paperWidthMm']) ||
      ![58,80].includes(body.paperWidthMm)) return failure('INVALID_PRINTER_SETTINGS')
  return foodWrite(db,actor,companyId,MANAGERS,'printer.configure',body,({companyId,actorId,now}) => {
    db.prepare("INSERT INTO food_print_settings(company_id,paper_width_mm,updated_at,updated_by) VALUES(?,?,?,?) ON CONFLICT(company_id) DO UPDATE SET paper_width_mm=excluded.paper_width_mm,updated_at=excluded.updated_at,updated_by=excluded.updated_by")
      .run(companyId,body.paperWidthMm,now,actorId)
    foodEvent(db,companyId,actorId,'printer.configured',companyId,{paperWidthMm:body.paperWidthMm},now)
    return {printer:{paperWidthMm:body.paperWidthMm,driver:'system-dialog',automaticConfirmation:false}}
  })
}

// Output is plain structured text for the operating system print dialog. It is
// NOT a fiscal document and contains no NFC-e, tax amount or authorization key.
export function printJobPayload(db,companyId,jobId,userId=null) {
  const job=db.prepare("SELECT j.id,j.station,j.status,j.attempts,j.claimed_by,j.lease_until,j.started_at,j.order_id,o.channel,o.status AS order_status,o.customer_name,o.delivery_address,o.created_at,o.total_cents,o.delivery_fee_cents,o.check_id,c.name AS company_name,t.number AS table_number FROM food_print_jobs j JOIN food_orders o ON o.company_id=j.company_id AND o.id=j.order_id JOIN companies c ON c.id=j.company_id LEFT JOIN food_checks ch ON ch.company_id=o.company_id AND ch.id=o.check_id LEFT JOIN food_tables t ON t.company_id=ch.company_id AND t.id=ch.table_id WHERE j.company_id=? AND j.id=?")
    .get(companyId,jobId)
  if (!job) return null
  const items=db.prepare('SELECT name,quantity,unit_price_cents,note FROM food_order_items WHERE company_id=? AND order_id=? AND (?=\'all\' OR print_station=?) ORDER BY position')
    .all(companyId,job.order_id,job.station,job.station)
  const settings=db.prepare('SELECT paper_width_mm FROM food_print_settings WHERE company_id=?').get(companyId)
  const heldByUser=job.status==='claimed' && userId!==null && job.claimed_by===userId && job.lease_until>=Date.now()
  return {
    job:{id:job.id,status:job.status,attempts:job.attempts,
      canStart:heldByUser && job.started_at===null && job.order_status!=='cancelled',
      canResolve:heldByUser},
    receipt:{orderId:job.order_id,companyName:job.company_name,customerName:job.customer_name,
      channel:job.channel,station:job.station,tableNumber:job.table_number??null,deliveryAddress:job.delivery_address,
      createdAt:job.created_at,
      totalCents:job.station==='all'?job.total_cents:items.reduce((sum,line)=>sum+line.quantity*line.unit_price_cents,0),
      deliveryFeeCents:job.station==='all'?job.delivery_fee_cents:0,items,
      paperWidthMm:settings?.paper_width_mm??80,
      heading:'COMANDA INTERNA - NAO FISCAL'}
  }
}

export function setFoodPrintStation(db,actor,companyId,id,body) {
  if(!UUID.test(id)||!isBody(body,['idempotencyKey','station'],['idempotencyKey','station'])||
     !['kitchen','bar'].includes(body.station))return failure('INVALID_PRINT_STATION')
  return foodWrite(db,actor,companyId,MANAGERS,'product.station:'+id,body,({companyId,actorId,now})=>{
    const changed=db.prepare('UPDATE food_products SET print_station=? WHERE company_id=? AND id=?')
      .run(body.station,companyId,id)
    if(!changed.changes)return failure('PRODUCT_NOT_FOUND',404)
    foodEvent(db,companyId,actorId,'product.print_station_changed',id,{station:body.station},now)
    return {product:{id,station:body.station}}
  })
}
