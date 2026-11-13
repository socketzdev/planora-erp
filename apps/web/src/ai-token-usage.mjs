// Metadados operacionais do provedor. Sem prompts, chaves, preços ou PII.
const count=value=>value===null||(Number.isSafeInteger(value)&&value>=0&&value<=10000000);
export function validAITokenUsage(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 if(Object.keys(value).length!==3
   ||!['promptTokens','responseTokens','totalTokens'].every(key=>Object.hasOwn(value,key)&&count(value[key])))return false;
 return value.totalTokens===null||(value.promptTokens===null||value.totalTokens>=value.promptTokens)
   &&(value.responseTokens===null||value.totalTokens>=value.responseTokens)
   &&(value.promptTokens===null||value.responseTokens===null
     ||value.totalTokens>=value.promptTokens+value.responseTokens);
}
export function tokenUsageLabel(value){
 if(!validAITokenUsage(value))return 'Uso do provedor indisponível';
 const asNumber=new Intl.NumberFormat('pt-BR');
 return value.totalTokens!==null?`${asNumber.format(value.totalTokens)} tokens reportados pelo Gemini`
   :value.promptTokens!==null||value.responseTokens!==null
     ?`Entrada: ${value.promptTokens===null?'n/d':asNumber.format(value.promptTokens)} · Saída: ${value.responseTokens===null?'n/d':asNumber.format(value.responseTokens)} tokens`
     :'Tokens não informados pelo Gemini';
}
