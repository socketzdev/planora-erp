/** Respostas de outro tenant, empresa ou período nunca podem aparecer na tela atual. */
export function readScopedInsights(record,scope){
  if(typeof scope!=='string'||!scope||!record||record.scope!==scope)return null;
  return record.data??null;
}
