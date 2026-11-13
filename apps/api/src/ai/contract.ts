// Contrato público sem dependência do provedor; nenhum segredo passa ao browser.
export type AIMessage = { role:'user'|'model'; text:string };
export type AIInput = { message:string; history:AIMessage[]; consent:true };
export type AIErrorCode = 'INVALID_INPUT'|'AI_CONSENT_REQUIRED';
const unsafe=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
export function parseAIInput(body:Record<string,unknown>):AIInput|null {
  if(Object.keys(body).some(key=>!['message','history','consent'].includes(key)))return null;
  if(body.consent!==true||typeof body.message!=='string'||typeof body.history!=='object'
    ||!Array.isArray(body.history))return null;
  const message=body.message.trim();
  if(message.length<1||message.length>2400||unsafe.test(message)||body.history.length>8)return null;
  const history:AIMessage[]=[];
  for(const entry of body.history){
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return null;
    const item=entry as Record<string,unknown>;
    if(Object.keys(item).some(key=>!['role','text'].includes(key))
      ||(item.role!=='user'&&item.role!=='model')
      ||typeof item.text!=='string'||item.text.length<1||item.text.length>1800
      ||unsafe.test(item.text))return null;
    history.push({role:item.role,text:item.text});
  }
  return {message,history,consent:true};
}
export function validGeminiModel(value:string):boolean{
  return /^gemini-[a-z0-9][a-z0-9.-]{1,64}$/.test(value);
}
