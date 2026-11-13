// ESC/POS seguro para comandas de PRODUÇÃO. Não gera cupom fiscal.
const forbidden=/[\x00-\x1f\x7f-\x9f]/g;
const asText=(value,max=100)=>String(value??'').normalize('NFKD')
  .replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,'?')
  .replace(forbidden,' ').trim().slice(0,max);
const textLength=(s,min,max)=>typeof s==='string'&&s.length>=min&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s);
export function validatePrintRequest(request){
  if(!request||typeof request!=='object'||Array.isArray(request))return false;
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(!uuid.test(request.attemptId)||!uuid.test(request.jobId)||!['58','80'].includes(request.paperSize))return false;
  const job=request.job;
  if(!job||typeof job!=='object'||job.id!==request.jobId||!uuid.test(job.id)||!uuid.test(job.sessionId))return false;
  const p=job.payload;
  if(p?.delivery && (!textLength(p.delivery.customerName,1,100)
    || !/^[0-9]{8,13}$/.test(p.delivery.phone)
    || !textLength(p.delivery.address,5,240)
    || (p.delivery.notes!==undefined&&!textLength(p.delivery.notes,0,300))))return false;
  return !!p&&p.sessionId===job.sessionId&&textLength(p.tableName,1,60)
    &&textLength(p.tableArea,0,60)&&Array.isArray(p.items)
    &&p.items.length>=1&&p.items.length<=100
    &&p.items.every(i=>i&&uuid.test(i.id)&&textLength(i.name,1,100)
      &&Number.isInteger(i.quantity)&&i.quantity>=1&&i.quantity<=99
      &&textLength(i.notes,0,200));
}
function wrap(line,width){
  const input=asText(line,500);
  const result=[];let rest=input;
  while(rest.length>width){let at=rest.lastIndexOf(' ',width);if(at<width/3)at=width;result.push(rest.slice(0,at).trimEnd());rest=rest.slice(at).trimStart();}
  result.push(rest);return result;
}
export function renderEscPos(request){
  if(!validatePrintRequest(request))throw new TypeError('INVALID_PRINT_REQUEST');
  const width=request.paperSize==='58'?32:48;
  const p=request.job.payload;
  const lines=['PLANORA FOOD','COMANDA DE PRODUCAO', '-'.repeat(width),
    ...wrap(p.tableName,width),...wrap(p.tableArea,width),
    ...(p.delivery ? [...wrap('CLIENTE: '+p.delivery.customerName,width),
      ...wrap('TEL: '+p.delivery.phone,width),...wrap('ENDERECO: '+p.delivery.address,width),
      ...(p.delivery.notes ? wrap('OBS: '+p.delivery.notes,width) : [])] : []),
    'VIA '+asText(request.jobId.slice(0,8)).toUpperCase(),
    'ATEND. '+asText(request.job.sessionId.slice(0,8)).toUpperCase(),'-'.repeat(width)];
  for(const item of p.items){
    for(const line of wrap(item.quantity+'x '+item.name,width))lines.push(line);
    if(item.notes)for(const line of wrap('  OBS: '+item.notes,width))lines.push(line);
  }
  lines.push('-'.repeat(width),'CONFERIR ITENS E PAPEL','REIMPRESSAO PODE DUPLICAR PREPARO','','','','');
  const body=Buffer.from(lines.join('\n')+'\n','ascii');
  // Reset, texto simples e corte (se suportado pelo equipamento).
  return Buffer.concat([Buffer.from([0x1b,0x40]),body,Buffer.from([0x1d,0x56,0x42,0])]);
}
