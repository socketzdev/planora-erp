// Histórico de sessão do AI Hub. Mantém apenas mensagens e metadados de UI
// em memória React. Tokens de aprovação e credenciais nunca são armazenados aqui.
export const HUB_MAX_CONVERSATIONS=8;
export const HUB_MAX_MESSAGES=24;
export const HUB_MAX_EVENTS=18;
export const HUB_EVENT_TYPES=Object.freeze(['requested','responded','approval','completed','rejected','failed','cancelled']);

export function newHubConversation(id,now=Date.now()){
 if(typeof id!=='string'||id.length<10||id.length>80)throw Error('INVALID_CONVERSATION_ID');
 return {id,title:'Nova conversa',createdAt:now,updatedAt:now,messages:[],events:[]};
}
export function hubTitle(message){
 const value=typeof message==='string'?message.normalize('NFKC').replace(/\s+/g,' ').trim():'';
 return value.length>64?value.slice(0,61).trimEnd()+'…':value||'Nova conversa';
}
export function addHubConversation(chats,conversation){
 if(!Array.isArray(chats)||!conversation||typeof conversation.id!=='string')return chats;
 return [conversation,...chats.filter(item=>item.id!==conversation.id)].slice(0,HUB_MAX_CONVERSATIONS);
}
export function addHubMessage(chats,id,message,now=Date.now()){
 if(!Array.isArray(chats)||!message||!['user','model'].includes(message.role)
  ||typeof message.text!=='string'||!message.text.trim()||message.text.length>8000)return chats;
 return chats.map(chat=>{
  if(chat.id!==id)return chat;
  const firstUser=message.role==='user'&&!chat.messages.some(item=>item.role==='user');
  return {...chat,title:firstUser?hubTitle(message.text):chat.title,updatedAt:now,
   messages:[...chat.messages,{role:message.role,text:message.text}].slice(-HUB_MAX_MESSAGES)};
 });
}
export function addHubEvent(chats,id,event,now=Date.now()){
 if(!Array.isArray(chats)||!event||!HUB_EVENT_TYPES.includes(event.kind)
  ||typeof event.label!=='string'||!event.label.trim()||event.label.length>160)return chats;
 return chats.map(chat=>chat.id!==id?chat:{...chat,updatedAt:now,
  events:[...chat.events,{kind:event.kind,label:event.label,at:now}].slice(-HUB_MAX_EVENTS)});
}
export function clearHubConversation(chats,id,now=Date.now()){
 return Array.isArray(chats)?chats.map(chat=>chat.id===id?newHubConversation(id,now):chat):[];
}
export function hubRecent(chats,query=''){
 const normalized=typeof query==='string'?query.trim().normalize('NFKC').toLocaleLowerCase('pt-BR'):'';
 return [...(Array.isArray(chats)?chats:[])].sort((a,b)=>b.updatedAt-a.updatedAt)
  .filter(item=>!normalized||item.title.toLocaleLowerCase('pt-BR').includes(normalized));
}
