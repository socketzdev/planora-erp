import {DEFAULT_GEMINI_MODEL,GEMINI_BASE,GeminiError,parseGeminiUsage} from './gemini';
import {validGeminiModel} from './contract';
import {type ResourceAction,validateStockDraft,validateTableDraft,type ResourceDraft} from './agent-resource-proposal';

const MAX_BODY=32768;
type ToolPart={text?:string;functionCall?:{name?:string;args?:unknown}};
type ToolReply={candidates?:{finishReason?:string;content?:{parts?:ToolPart[]}}[];promptFeedback?:{blockReason?:string};
 usageMetadata?:{promptTokenCount?:number;candidatesTokenCount?:number;totalTokenCount?:number}};
const functionNames:{[K in ResourceAction]:string}={'food.stock.create':'draft_food_stock','food.table.create':'draft_food_table'};

export async function proposeResourceWithGemini(message:string,action:ResourceAction,options:{apiKey:string;model?:string;fetcher?:typeof fetch;timeoutMs?:number}):
 Promise<{draft:ResourceDraft|null;clarification:string|null;model:string;tokenUsage:ReturnType<typeof parseGeminiUsage>}>{
 const model=options.model??DEFAULT_GEMINI_MODEL;
 if(!validGeminiModel(model))throw new GeminiError(503,'AI_MODEL_INVALID');
 if(!options.apiKey||options.apiKey.length<12)throw new GeminiError(503,'AI_NOT_CONFIGURED');
 const name=functionNames[action];
 const stock=action==='food.stock.create';
 const props=stock?{
   name:{type:'STRING',description:'Nome EXPLÍCITO do item/insumo'},
   unit:{type:'STRING',enum:['un','kg','g','l','ml'],description:'Unidade EXPLÍCITA'},
   quantity:{type:'NUMBER',description:'Quantidade inicial declarada no pedido, não invente'},
   minQuantity:{type:'NUMBER',description:'Estoque mínimo informado, não invente'}
 }:{
   name:{type:'STRING',description:'Identificador/nome EXPLÍCITO da mesa'},
   area:{type:'STRING',description:'Área explicitamente informada, como Salão'},
   capacity:{type:'INTEGER',description:'Capacidade em pessoas explicitamente informada ou null'}
 };
 let response:Response;
 try{
  response=await (options.fetcher??fetch)(GEMINI_BASE+encodeURIComponent(model)+':generateContent',{
   method:'POST',redirect:'error',
   headers:{'content-type':'application/json','x-goog-api-key':options.apiKey},
   body:JSON.stringify({
    systemInstruction:{parts:[{text:stock
      ?'Você propõe SOMENTE o cadastro de um item de estoque no Planora Food. Responda com a ferramenta draft_food_stock só se NOME, UNIDADE, QUANTIDADE INICIAL e MÍNIMO estiverem EXPLÍCITOS no texto atual. Não invente valores. Caso falte algo, pergunte em uma frase curta sem chamar ferramenta. Nunca execute ações.'
      :'Você propõe SOMENTE o cadastro de uma mesa no Planora Food. Use a ferramenta draft_food_table apenas se NOME da mesa e ÁREA estiverem EXPLÍCITOS. Capacidade é opcional: use null quando não foi informada. Não invente. Se faltar nome ou área, pergunte sem chamar ferramenta. Nunca execute ações.'}]},
    contents:[{role:'user',parts:[{text:message}]}],
    tools:[{functionDeclarations:[{
      name,description:'Rascunho de cadastro que NÃO executa escrita; requer confirmação humana na interface.',
      parameters:{type:'OBJECT',properties:props,required:stock?['name','unit','quantity','minQuantity']:['name','area','capacity']}
    }]}],
    toolConfig:{functionCallingConfig:{mode:'AUTO'}},
    generationConfig:{temperature:0,maxOutputTokens:512},store:false
   }),
   signal:AbortSignal.timeout(options.timeoutMs??18000)
  });
 }catch{throw new GeminiError(503,'AI_PROVIDER_UNAVAILABLE');}
 if(response.status===429)throw new GeminiError(429,'AI_PROVIDER_RATE_LIMIT');
 if(!response.ok)throw new GeminiError(503,'AI_PROVIDER_UNAVAILABLE');
 if(!response.body)throw new GeminiError(503,'AI_PROVIDER_UNAVAILABLE');
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;let raw:ToolReply;
 try{
  while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;
   if(size>MAX_BODY)throw new GeminiError(503,'AI_PROVIDER_UNAVAILABLE');chunks.push(chunk.value);}
  const buffer=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.byteLength;}
  raw=JSON.parse(new TextDecoder().decode(buffer)) as ToolReply;
 }catch(error){if(error instanceof GeminiError)throw error;throw new GeminiError(503,'AI_PROVIDER_UNAVAILABLE');}
 finally{reader.releaseLock();}
 if(raw.promptFeedback?.blockReason)throw new GeminiError(422,'AI_CONTENT_BLOCKED');
 const candidate=raw.candidates?.[0];
 if(candidate?.finishReason==='SAFETY'||candidate?.finishReason==='PROHIBITED_CONTENT')throw new GeminiError(422,'AI_CONTENT_BLOCKED');
 if(candidate?.finishReason!=='STOP')throw new GeminiError(503,'AI_INCOMPLETE_RESPONSE');
 const parts=candidate.content?.parts??[],calls=parts.filter(part=>part.functionCall);
 if(calls.length>1||parts.some(part=>part.functionCall&&part.functionCall.name!==name))
   throw new GeminiError(503,'AI_INVALID_RESPONSE');
 const tokenUsage=parseGeminiUsage(raw.usageMetadata);
 if(calls.length){
  if(stock){
   const item=validateStockDraft(calls[0].functionCall?.args);
   if(item)return {draft:{action:'food.stock.create',item},clarification:null,model,tokenUsage};
  }else{
   const table=validateTableDraft(calls[0].functionCall?.args);
   if(table)return {draft:{action:'food.table.create',table},clarification:null,model,tokenUsage};
  }
 }
 const messageText=parts.map(part=>part.text??'').join('').trim();
 return {draft:null,clarification:messageText.length>0&&messageText.length<=600?messageText:
  stock?'Informe nome, unidade, quantidade inicial e estoque mínimo.':'Informe o nome da mesa e a área.',model,tokenUsage};
}
