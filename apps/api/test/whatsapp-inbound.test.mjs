import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {
  normalizeWhatsAppPhone,createWhatsAppVerificationChallenge,
  buildWhatsAppVerificationLink,hashWhatsAppVerificationChallenge,
  verifyMetaWhatsAppWebhook,extractSignedWhatsAppVerifications
} from '../dist/auth/whatsapp-inbound.js';

const metaSecret='meta-app-secret-only-in-isolated-test-123456';
const challengeKey='another-long-and-independent-server-challenge-secret';
const phoneNumberId='123456789012345';
const sender='5516999999999';
const sign=raw=>'sha256='+createHmac('sha256',metaSecret).update(raw).digest('hex');
const makeWebhook=(challenge,extra={})=>Buffer.from(JSON.stringify({
  object:'whatsapp_business_account',
  entry:[{id:'111',changes:[{field:'messages',value:{
    messaging_product:'whatsapp',metadata:{display_phone_number:'5516998888888',phone_number_id:phoneNumberId},
    messages:[{from:sender,id:'wamid.HBgLMTY1MDM4Nzk0MzkVAgARGBI0ODVEREUwQzEzQkVBRjQ1RUUA=',
      timestamp:'1794640000',type:'text',text:{body:'PLANORA VERIFICAR '+challenge}}]
  }}]}],
  ...extra
}));

test('inbound proof creates a strong, unique 192-bit challenge and user-opened wa.me link',()=>{
  const a=createWhatsAppVerificationChallenge(),b=createWhatsAppVerificationChallenge();
  assert.match(a,/^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(a,b);
  assert.equal(Buffer.from(a,'base64url').length,24);
  const link=buildWhatsAppVerificationLink('+5516988888888',a);
  assert.equal(new URL(link).hostname,'wa.me');
  assert.equal(new URL(link).searchParams.get('text'),'PLANORA VERIFICAR '+a);
  assert.equal(buildWhatsAppVerificationLink('not-a-number',a),null);
  assert.equal(buildWhatsAppVerificationLink(sender,'not-a-challenge'),null);
});
test('phone normalization only accepts E.164 without formatting ambiguity',()=>{
  assert.equal(normalizeWhatsAppPhone('+5516999999999'),'+5516999999999');
  assert.equal(normalizeWhatsAppPhone('5516999999999'),'+5516999999999');
  for(const value of ['+55 (16) 99999-9999','0011223344','+','+551699999999900000',
    '5516;DROP TABLE',{},null,undefined])
    assert.equal(normalizeWhatsAppPhone(value),null);
});
test('signed inbound webhook produces phone-bound candidate, and no outbound code',()=>{
  const nonce=createWhatsAppVerificationChallenge(),raw=makeWebhook(nonce),signature=sign(raw);
  assert.equal(verifyMetaWhatsAppWebhook(raw,signature,metaSecret),true);
  const records=extractSignedWhatsAppVerifications(raw,signature,metaSecret,phoneNumberId,challengeKey);
  assert.equal(records.length,1);
  assert.deepEqual(records[0],{
    senderPhoneE164:'+5516999999999',
    messageId:'wamid.HBgLMTY1MDM4Nzk0MzkVAgARGBI0ODVEREUwQzEzQkVBRjQ1RUUA=',
    challengeHash:hashWhatsAppVerificationChallenge(nonce,challengeKey)
  });
  assert.ok(!JSON.stringify(records).includes(nonce),'do not persist or log the raw login challenge');
});
test('forged or tampered webhooks fail closed before parsing',()=>{
  const nonce=createWhatsAppVerificationChallenge(),raw=makeWebhook(nonce),signature=sign(raw);
  for(const s of [undefined,'sha256=0','sha256='+('0'.repeat(64)),signature+'00','',null])
    assert.equal(verifyMetaWhatsAppWebhook(raw,s,metaSecret),false);
  const tampered=Buffer.from(raw.toString().replace(sender,'5516990000000'));
  assert.deepEqual(extractSignedWhatsAppVerifications(tampered,signature,metaSecret,phoneNumberId,challengeKey),[]);
  assert.deepEqual(extractSignedWhatsAppVerifications(raw,signature,'wrong-secret-very-very-long',
    phoneNumberId,challengeKey),[]);
  assert.deepEqual(extractSignedWhatsAppVerifications(raw,signature,metaSecret,
    '000000000000000',challengeKey),[]);
});
test('non-text, arbitrary messages, status callbacks and duplicated message IDs are not accepted',()=>{
  const nonce=createWhatsAppVerificationChallenge();
  const original=JSON.parse(makeWebhook(nonce).toString());
  const value=original.entry[0].changes[0].value,good=value.messages[0];
  value.messages=[
    {...good,type:'image'},
    {...good,text:{body:'Hi, how are you?'}},
    {...good,text:{body:'PLANORA VERIFICAR attack'}},
    good,
    good
  ];
  const raw=Buffer.from(JSON.stringify(original));
  assert.equal(extractSignedWhatsAppVerifications(raw,sign(raw),metaSecret,phoneNumberId,challengeKey).length,1);
  value.messages=[];value.statuses=[{id:'wamid.status',status:'delivered',recipient_id:sender}];
  const statuses=Buffer.from(JSON.stringify(original));
  assert.deepEqual(extractSignedWhatsAppVerifications(statuses,sign(statuses),metaSecret,
    phoneNumberId,challengeKey),[]);
});
test('large payloads and malformed signatures cannot create login candidates',()=>{
  const nonce=createWhatsAppVerificationChallenge(),raw=makeWebhook(nonce);
  assert.equal(verifyMetaWhatsAppWebhook(Buffer.alloc(65537),sign(Buffer.alloc(65537)),metaSecret),false);
  assert.deepEqual(extractSignedWhatsAppVerifications(Buffer.from('{'),sign(Buffer.from('{')),
    metaSecret,phoneNumberId,challengeKey),[]);
  const wrongTarget=JSON.parse(raw.toString());
  wrongTarget.entry[0].changes[0].value.metadata.phone_number_id='99999999999999';
  const edited=Buffer.from(JSON.stringify(wrongTarget));
  assert.deepEqual(extractSignedWhatsAppVerifications(edited,sign(edited),metaSecret,phoneNumberId,challengeKey),[]);
});
test('secret-scoped digest prevents raw challenge disclosure and cross-key replay',()=>{
  const nonce=createWhatsAppVerificationChallenge();
  const a=hashWhatsAppVerificationChallenge(nonce,challengeKey);
  const b=hashWhatsAppVerificationChallenge(nonce,'other-independent-long-server-secret-foo');
  assert.match(a,/^[a-f0-9]{64}$/);
  assert.notEqual(a,b);
  assert.equal(hashWhatsAppVerificationChallenge(nonce,'short'),null);
  assert.equal(hashWhatsAppVerificationChallenge('bad',challengeKey),null);
});
