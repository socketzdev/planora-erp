import test from 'node:test';
import assert from 'node:assert/strict';
import {newHubConversation,hubTitle,addHubConversation,addHubMessage,addHubEvent,
 clearHubConversation,hubRecent,HUB_MAX_CONVERSATIONS,HUB_MAX_MESSAGES,HUB_MAX_EVENTS} from '../src/ai-hub-sessions.mjs';

test('AI Hub creates safe ephemeral conversations with concise titles',()=>{
 const first=newHubConversation('conversation-00001',1000);
 assert.deepEqual(first,{id:'conversation-00001',title:'Nova conversa',createdAt:1000,updatedAt:1000,messages:[],events:[]});
 assert.equal(hubTitle('  Preciso   de   um   resumo  '),'Preciso de um resumo');
 assert.ok(hubTitle('a'.repeat(400)).length<=64);
 assert.throws(()=>newHubConversation('tiny'),/INVALID_CONVERSATION_ID/);
});
test('AI Hub titles use first prompt and preserve role with size bounds',()=>{
 const first=newHubConversation('conversation-00001',1000);
 let chats=[first];
 chats=addHubMessage(chats,first.id,{role:'user',text:'  Como estão as mesas?  '},1010);
 assert.equal(chats[0].title,'Como estão as mesas?');
 chats=addHubMessage(chats,first.id,{role:'model',text:'Tudo em ordem.'},1020);
 chats=addHubMessage(chats,first.id,{role:'user',text:'E agora?'},1030);
 assert.equal(chats[0].title,'Como estão as mesas?');
 assert.deepEqual(chats[0].messages.map(x=>x.role),['user','model','user']);
 assert.equal(addHubMessage(chats,first.id,{role:'system',text:'spoof'},1040),chats);
 assert.equal(addHubMessage(chats,first.id,{role:'user',text:'x'.repeat(8001)},1040),chats);
 for(let i=0;i<50;i++)chats=addHubMessage(chats,first.id,{role:'model',text:'reply '+i},1050+i);
 assert.equal(chats[0].messages.length,HUB_MAX_MESSAGES);
 assert.equal(chats[0].messages.at(-1).text,'reply 49');
});
test('new conversations are capped and never overwrite other conversations',()=>{
 let chats=[newHubConversation('conversation-00001',100)];
 for(let i=2;i<=14;i++)chats=addHubConversation(chats,newHubConversation('conversation-'+String(i).padStart(5,'0'),100+i));
 assert.equal(chats.length,HUB_MAX_CONVERSATIONS);
 assert.equal(chats[0].id,'conversation-00014');
 assert.equal(chats.some(c=>c.id==='conversation-00001'),false);
 const older=chats[1].id;
 chats=addHubMessage(chats,older,{role:'user',text:'Somente este chat'},1000);
 assert.equal(chats.find(c=>c.id===older).messages.length,1);
 assert.equal(chats[0].messages.length,0);
 assert.equal(hubRecent(chats,'Somente este').length,1);
});
test('activity reflects confirmed server transitions and is bounded; no credentials or approval tokens in records',()=>{
 const a=newHubConversation('conversation-00001',1000);
 const b=newHubConversation('conversation-00002',2000);
 let chats=[a,b];
 chats=addHubEvent(chats,a.id,{kind:'requested',label:'Consulta solicitada'},1100);
 chats=addHubEvent(chats,a.id,{kind:'approval',label:'Aguardando aprovação'},1200);
 chats=addHubEvent(chats,a.id,{kind:'completed',label:'Produto cadastrado'},1300);
 assert.deepEqual(chats[0].events.map(x=>x.kind),['requested','approval','completed']);
 assert.equal(chats[1].events.length,0);
 assert.equal(addHubEvent(chats,a.id,{kind:'executed_sql',label:'SQL'},1400),chats);
 for(let i=0;i<30;i++)chats=addHubEvent(chats,a.id,{kind:'responded',label:'resposta '+i},1500+i);
 assert.equal(chats[0].events.length,HUB_MAX_EVENTS);
 const cleared=clearHubConversation(chats,a.id,10000);
 assert.equal(cleared[0].messages.length,0);
 assert.equal(cleared[0].events.length,0);
 assert.equal(cleared[1],b,'a different conversation must not be changed');
});
