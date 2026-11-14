import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

const challengePattern=/^PLANORA VERIFICAR ([A-Za-z0-9_-]{32})$/;
const signaturePattern=/^sha256=([a-fA-F0-9]{64})$/;
const digitsPattern=/^[1-9][0-9]{7,14}$/;
const maxWebhookBytes=65536;

export type WhatsAppInboundProof={
  senderPhoneE164:string;
  messageId:string;
  challengeHash:string;
};

// Use the sender number verified by the signed Meta webhook, not the profile name,
// contacts supplied by the browser, or a user-controlled phone number in the text.
export function normalizeWhatsAppPhone(value:unknown):string|null{
  if(typeof value!=='string')return null;
  const digits=value.startsWith('+')?value.slice(1):value;
  return digitsPattern.test(digits)?'+'+digits:null;
}

export function createWhatsAppVerificationChallenge():string{
  // 24 random bytes = 192 bits; single-use and short-lived server-side.
  return randomBytes(24).toString('base64url');
}

export function buildWhatsAppVerificationLink(businessPhone:unknown,challenge:string):string|null{
  const number=normalizeWhatsAppPhone(businessPhone);
  if(!number||!isValidChallenge(challenge))return null;
  // Opening a wa.me URL never sends a message by itself. The user must tap Send.
  return 'https://wa.me/'+number.slice(1)+'?text='+
    encodeURIComponent('PLANORA VERIFICAR '+challenge);
}

function isValidChallenge(value:unknown):value is string{
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(value))return false;
  const bytes=Buffer.from(value,'base64url');
  return bytes.length===24&&bytes.toString('base64url')===value;
}

export function hashWhatsAppVerificationChallenge(challenge:string,serverKey:string):string|null{
  if(!isValidChallenge(challenge)||Buffer.byteLength(serverKey,'utf8')<32)return null;
  // The database stores a keyed digest, not the challenge visible in WhatsApp.
  return createHmac('sha256',serverKey).update('planora-wa-proof-v1\0'+challenge).digest('hex');
}

// Verify on EXACT raw webhook bytes, before JSON.parse. The verify-token used
// for Meta's GET subscription handshake is NOT a substitute for this signature.
export function verifyMetaWhatsAppWebhook(
  raw:Buffer,signature:unknown,metaAppSecret:string
):boolean{
  if(!Buffer.isBuffer(raw)||raw.length===0||raw.length>maxWebhookBytes
    ||typeof signature!=='string'||typeof metaAppSecret!=='string'
    ||Buffer.byteLength(metaAppSecret,'utf8')<16)return false;
  const match=signaturePattern.exec(signature);
  if(!match)return false;
  const actual=Buffer.from(match[1],'hex');
  const expected=createHmac('sha256',metaAppSecret).update(raw).digest();
  return timingSafeEqual(actual,expected);
}

export function extractSignedWhatsAppVerifications(
  raw:Buffer,signature:unknown,metaAppSecret:string,
  expectedPhoneNumberId:string,serverChallengeKey:string
):WhatsAppInboundProof[]{
  if(!verifyMetaWhatsAppWebhook(raw,signature,metaAppSecret)
    ||!/^[0-9]{4,32}$/.test(expectedPhoneNumberId)
    ||Buffer.byteLength(serverChallengeKey,'utf8')<32)return [];
  let payload:unknown;
  try{payload=JSON.parse(raw.toString('utf8')) as unknown;}
  catch{return [];}
  if(!isRecord(payload)||payload.object!=='whatsapp_business_account'
    ||!Array.isArray(payload.entry)||payload.entry.length>10)return [];
  const out:WhatsAppInboundProof[]=[],seen=new Set<string>();
  for(const entry of payload.entry){
    if(!isRecord(entry)||!Array.isArray(entry.changes)||entry.changes.length>10)continue;
    for(const change of entry.changes){
      if(!isRecord(change)||change.field!=='messages'||!isRecord(change.value))continue;
      const value=change.value;
      if(!isRecord(value.metadata)
        ||value.metadata.phone_number_id!==expectedPhoneNumberId
        ||!Array.isArray(value.messages)||value.messages.length>25)continue;
      for(const message of value.messages){
        if(!isRecord(message)||message.type!=='text'||!isRecord(message.text)
          ||typeof message.text.body!=='string'||message.text.body.length>128
          ||typeof message.id!=='string'||!/^[A-Za-z0-9_.+/=-]{10,256}$/.test(message.id)
          ||seen.has(message.id))continue;
        const sender=normalizeWhatsAppPhone(message.from);
        const match=challengePattern.exec(message.text.body);
        if(!sender||!match||!isValidChallenge(match[1]))continue;
        const digest=hashWhatsAppVerificationChallenge(match[1],serverChallengeKey);
        if(!digest)continue;
        seen.add(message.id);
        out.push({senderPhoneE164:sender,messageId:message.id,challengeHash:digest});
      }
    }
  }
  return out;
}

function isRecord(value:unknown):value is Record<string,unknown>{
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
