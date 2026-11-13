// Contrato público sem dependência do provedor; nenhum segredo passa ao browser.
export type AIMessage = { role:'user'|'model'; text:string };
export type AIInput = { message:string; history:AIMessage[]; consent:true };
export type AIErrorCode = 'INVALID_INPUT'|'AI_CONSENT_REQUIRED'|'AI_SENSITIVE_INPUT';
// Bloqueio conservador de identificadores diretos e credenciais comuns.
// Não substitui uma classificação completa de PII nem garante detecção de todo segredo.
const directSensitive=/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}\b|\b\d{2}[. ]?\d{3}[. ]?\d{3}[\/ ]?\d{4}[- ]?\d{2}\b|\bAIza[A-Za-z0-9_-]{20,}\b|\bsk-[A-Za-z0-9_-]{20,}\b|\bBearer\s+[A-Za-z0-9._~-]{16,}\b|\b(?:senha|password|token|api[_ -]?key)\s*[:=]\s*\S{4,}/i;
export function containsSensitiveInput(input:AIInput):boolean{
  return [input.message,...input.history.map(item=>item.text)].some(text=>directSensitive.test(text));
}
const unsafe=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
export function parseAIInput(body:Record<string,unknown>):AIInput|null {
  if(Object.keys(body).some(key=>!['message','history','consent'].includes(key)))return null;
  if(body.consent!==true||typeof body.message!=='string'||typeof body.history!=='object'
    ||!Array.isArray(body.history))return null;
  const message=body.message.trim();
  if(message.length<1||message.length>2400||unsafe.test(message)||body.history.length>6)return null;
  const history:AIMessage[]=[];
  for(const entry of body.history){
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return null;
    const item=entry as Record<string,unknown>;
    if(Object.keys(item).some(key=>!['role','text'].includes(key))
      ||(item.role!=='user'&&item.role!=='model')
      ||typeof item.text!=='string'||item.text.length<1||item.text.length>1200
      ||unsafe.test(item.text))return null;
    history.push({role:item.role,text:item.text});
  }
  return {message,history,consent:true};
}
export function validGeminiModel(value:string):boolean{
  return /^gemini-[a-z0-9][a-z0-9.-]{1,64}$/.test(value);
}
