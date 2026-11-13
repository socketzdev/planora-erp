// Sem credenciais persistidas. Apenas o terminal com agente local pode enviar ESC/POS.
export class ThermalAgentError extends Error{
  constructor(code){super('Não foi possível confirmar o envio à impressora local.');this.code=code;}
}
export async function printWithLocalAgent(fetcher,job,paperSize,key,port=17841,attemptId=globalThis.crypto.randomUUID()){
  if(!job||typeof job.id!=='string'||!['58','80'].includes(paperSize)
    ||typeof key!=='string'||key.length<32||!Number.isInteger(port)||port<1024||port>65535
    ||typeof attemptId!=='string'||!attemptId)throw new ThermalAgentError('INVALID_INPUT');
  let response;
  try {
    response=await fetcher('http://127.0.0.1:'+port+'/print',{
      method:'POST',mode:'cors',cache:'no-store',headers:{
        'content-type':'application/json','x-planora-print-key':key
      },body:JSON.stringify({jobId:job.id,attemptId,paperSize,job})
    });
  }catch{throw new ThermalAgentError('AGENT_UNREACHABLE');}
  let data;
  try{data=await response.json();}catch{throw new ThermalAgentError('UNKNOWN_PRINT_STATUS');}
  if(!response.ok)throw new ThermalAgentError(
    typeof data?.code==='string'?data.code:'UNKNOWN_PRINT_STATUS');
  if(data?.state!=='sent_to_socket'||data?.physicalConfirmed!==false)
    throw new ThermalAgentError('UNKNOWN_PRINT_STATUS');
  return data;
}
