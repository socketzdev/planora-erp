import type {ServerResponse} from 'node:http';
import { accessHandled,fail,respond,TenantAccessError,userFor,withContext } from '../auth/tenant-context';
import { ids,onlyKeys,readJson,type Service,type SessionRequest } from '../food/session-shared';
import {parseAIInput} from './contract';
import {authorizeFoodAI,readFoodAIContext} from './context';
import {GeminiError,generateGemini} from './gemini';

// Apenas 1 inferência simultânea por identidade e 4 por instância. O limite
// de custo durável está no PostgreSQL (food_ai_admit), não neste Map.
const active=new Set<string>();

export async function planoraFoodAI(
  req:SessionRequest,res:ServerResponse,service:Service,trustedOrigin:string
):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  let activeKey:string|null=null;
  let acquired=false;
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params);
    if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,['message','history','consent']))
      return respond(res,400,{code:'INVALID_INPUT'});
    if(body.consent!==true)return respond(res,400,{code:'AI_CONSENT_REQUIRED'});
    const input=parseAIInput(body);
    if(!input)return respond(res,400,{code:'INVALID_INPUT'});
    // Mesmo sem provedor configurado, não divulgar capacidades a uma conta
    // que não tenha papel operacional ativo nesta filial.
    await withContext(service.pool,identity,scope.tenantId,async client=>{
      await authorizeFoodAI(client,scope);
    });
    const apiKey=process.env.GEMINI_API_KEY;
    if(!apiKey||apiKey.length<12)return respond(res,503,{code:'AI_NOT_CONFIGURED'});
    activeKey=`${scope.tenantId}:${scope.companyId}:${identity.userId}`;
    if(active.has(activeKey)||active.size>=4)return respond(res,429,{code:'AI_BUSY'});
    active.add(activeKey);
    acquired=true;
    const snapshot=await withContext(service.pool,identity,scope.tenantId,async client=>{
      const role=await authorizeFoodAI(client,scope);
      const context=await readFoodAIContext(client,scope,role);
      const usage=await client.query<{remaining:number}>(
        'SELECT public.food_ai_admit($1,$2,$3) AS remaining',
        [scope.tenantId,scope.companyId,scope.branchId]);
      return {context,remaining:usage.rows[0]?.remaining??0,role};
    });
    // Não manter a transação/locks abertos enquanto esperamos resposta do Google.
    const answer=await generateGemini(input,snapshot.context,{apiKey,model:process.env.GEMINI_MODEL});
    // Refazer a autorização ao final: usuário/permissão pode ser revogado
    // durante a geração. Nunca enviar o conteúdo a uma sessão revogada.
    await withContext(service.pool,identity,scope.tenantId,async client=>{
      const currentRole=await authorizeFoodAI(client,scope);
      if(currentRole!==snapshot.role)throw new TenantAccessError(403,'FORBIDDEN');
    });
    return respond(res,200,{
      answer:answer.answer,model:answer.model,role:snapshot.role,
      remainingToday:snapshot.remaining,contextAsOf:snapshot.context.asOf,
      sources:snapshot.role==='manager'?['mesas','cardápio','caixa manual de hoje','estoque mínimo']:['mesas','cardápio'],
      readOnly:true
    });
  }catch(error){
    if(error instanceof GeminiError)return respond(res,error.status,{code:error.code});
    if(error&&typeof error==='object'&&'code'in error){
      const code=String(error.code);
      if(code==='P7001')return respond(res,429,{code:'AI_QUOTA_EXCEEDED'});
      if(code==='42501')return respond(res,403,{code:'FORBIDDEN'});
      if(code==='55P03')return respond(res,503,{code:'UNAVAILABLE'});
    }
    return fail(res,error);
  }finally{if(acquired&&activeKey)active.delete(activeKey);}
}
