export class FoodReservationError extends Error{
  constructor(status,code='UNAVAILABLE'){super('Não foi possível consultar ou alterar a reserva.');this.status=status;this.code=code;}
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const date=/^\d{4}-\d{2}-\d{2}$/;
const validISO=value=>typeof value==='string'&&iso.test(value)&&Number.isFinite(Date.parse(value));
const endpoint=(company,branchId)=>'/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
 '/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branchId)+'/food/reservations';
const text=(value,max,required=false)=>typeof value==='string'&&value.trim().length<=max
  &&(!required||value.trim().length>0)&&!/[\u0000-\u001f\u007f]/.test(value);
const validateTimes=(start,end)=>validISO(start)&&validISO(end)
  &&Date.parse(end)>Date.parse(start)&&Date.parse(end)-Date.parse(start)<=8*3600000;
export function normalizeReservation(input){
  if(!input||typeof input!=='object'||!uuid.test(input.tableId)
    ||!text(input.customerName,100,true)||!text(input.phone,20)
    ||!text(input.notes,240)||!Number.isInteger(input.partySize)
    ||input.partySize<1||input.partySize>30||!validateTimes(input.startsAt,input.endsAt))return null;
  const customerName=input.customerName.trim(),phone=input.phone.replace(/\D/g,'');
  if(phone&&!/^\d{8,13}$/.test(phone))return null;
  return {tableId:input.tableId.toLowerCase(),customerName,phone,
    partySize:input.partySize,startsAt:input.startsAt,endsAt:input.endsAt,notes:input.notes.trim()};
}
const validReservation=r=>r&&typeof r==='object'&&uuid.test(r.id)
  &&uuid.test(r.tableId)&&typeof r.tableName==='string'&&r.tableName.length>0
  &&typeof r.customerName==='string'&&r.customerName.length>0
  &&typeof r.phone==='string'&&Number.isInteger(r.partySize)&&r.partySize>=1&&r.partySize<=30
  &&validateTimes(r.startsAt,r.endsAt)
  &&typeof r.notes==='string'&&['booked','cancelled','completed'].includes(r.status)
  &&Number.isInteger(r.revision)&&r.revision>=1&&typeof r.createdAt==='string';
async function json(response){
  let data;try{data=await response.json();}catch{throw new FoodReservationError(response.status);}
  if(!response.ok)throw new FoodReservationError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  return data;
}
function validAction(r){return r&&['booked','cancelled','completed'].includes(r.status)
  &&Number.isInteger(r.revision)&&r.revision>=1&&typeof r.replayed==='boolean';}
export async function getFoodReservations(fetcher,company,branchId,from,days=14,signal){
  if(typeof from!=='string'||!date.test(from)||Number.isNaN(Date.parse(from+'T12:00:00Z'))
     ||!Number.isInteger(days)||days<1||days>31)
    throw new FoodReservationError(400,'INVALID_QUERY');
  const data=await json(await fetcher(endpoint(company,branchId)+'?from='+encodeURIComponent(from)+'&days='+days,{
    credentials:'include',cache:'no-store',signal
  }));
  if(!data||!Array.isArray(data.reservations)||data.reservations.length>200
    ||!data.reservations.every(validReservation)||data.canManage!==true
    ||typeof data.hasMore!=='boolean'||data.from!==from||data.days!==days
    ||typeof data.timezone!=='string'||data.timezone.length>100)
    throw new FoodReservationError(503,'INVALID_RESPONSE');
  return data;
}
export async function createFoodReservation(fetcher,company,branchId,input,key){
  const payload=normalizeReservation(input);
  if(!payload||typeof key!=='string'||!uuid.test(key))
    throw new FoodReservationError(400,'INVALID_RESERVATION');
  const data=await json(await fetcher(endpoint(company,branchId),{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json','idempotency-key':key},
    body:JSON.stringify(payload)
  }));
  if(!validAction(data)||!uuid.test(data.id))throw new FoodReservationError(503,'INVALID_RESPONSE');
  return data;
}
export async function rescheduleFoodReservation(fetcher,company,branchId,reservationId,input){
  if(!uuid.test(reservationId)||!input||!uuid.test(input.tableId)
    ||!validateTimes(input.startsAt,input.endsAt)
    ||!Number.isInteger(input.expectedRevision)||input.expectedRevision<1)
    throw new FoodReservationError(400,'INVALID_RESERVATION');
  const data=await json(await fetcher(endpoint(company,branchId)+'/'+reservationId+'/reschedule',{
    method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},
    body:JSON.stringify({tableId:input.tableId,startsAt:input.startsAt,endsAt:input.endsAt,
      expectedRevision:input.expectedRevision})
  }));
  if(!validAction(data)||data.status!=='booked')throw new FoodReservationError(503,'INVALID_RESPONSE');
  return data;
}
export async function transitionFoodReservation(fetcher,company,branchId,reservationId,status,expectedRevision){
  if(!uuid.test(reservationId)||!['cancelled','completed'].includes(status)
    ||!Number.isInteger(expectedRevision)||expectedRevision<1)
    throw new FoodReservationError(400,'INVALID_RESERVATION');
  const data=await json(await fetcher(endpoint(company,branchId)+'/'+reservationId+'/transition',{
    method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},
    body:JSON.stringify({status,expectedRevision})
  }));
  if(!validAction(data)||data.status!==status)throw new FoodReservationError(503,'INVALID_RESPONSE');
  return data;
}
