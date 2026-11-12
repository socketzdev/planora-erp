// A emissão automática só pode imprimir o lote da confirmação atual quando
// a quantidade enviada pelo backend coincide com os rascunhos conhecidos.
// Se outro terminal confirmou itens no mesmo instante, não inventar o lote:
// oferecer reimpressão completa com aviso de duplicidade.
const printable=new Set(['sent','preparing','ready','delivered']);
export function selectTicketItems(items,itemIds=null){
  const ids=itemIds===null?null:new Set(itemIds);
  return items.filter(item=>printable.has(item.state)&&(!ids||ids.has(item.id)));
}
export function buildTicketBatch(previousDraftIds,confirmedItems,serverSentCount){
  if(!Array.isArray(previousDraftIds)||!Array.isArray(confirmedItems)
    ||!Number.isSafeInteger(serverSentCount)||serverSentCount<1)return null;
  const set=new Set(previousDraftIds);
  if(set.size!==previousDraftIds.length||!previousDraftIds.every(id=>typeof id==='string'&&id.length>0))return null;
  const eligible=selectTicketItems(confirmedItems,previousDraftIds);
  return eligible.length===serverSentCount&&eligible.length===set.size&&new Set(eligible.map(item=>item.id)).size===set.size ? eligible.map(item=>item.id) : null;
}
