import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliverPasswordResetEmail} from '../dist/auth/auth.js';

test('password-reset delivery uses the intended recipient and link',async()=>{
  const sent=[];
  const url='https://staging.example.test/redefinir-senha?token=synthetic-secret';
  await deliverPasswordResetEmail(async mail=>{sent.push(mail);return {accepted:[mail.to]};},
    'no-reply@example.test','user@example.test',url);
  assert.equal(sent.length,1);
  assert.equal(sent[0].from,'no-reply@example.test');
  assert.equal(sent[0].to,'user@example.test');
  assert.match(sent[0].text,/synthetic-secret/);
});

test('SMTP rejection fails closed without leaking provider details or reset token to logs',async()=>{
  const sensitive='synthetic-smtp-password-and-token';
  const original=console.error;
  const logs=[];
  console.error=(...args)=>logs.push(args.map(String).join(' '));
  try{
    await assert.rejects(
      deliverPasswordResetEmail(async()=>{throw new Error('SMTP credentials '+sensitive);},
        'no-reply@example.test','user@example.test','https://staging.example.test/reset?token='+sensitive),
      {message:'PASSWORD_RESET_DELIVERY_FAILED'}
    );
  }finally{console.error=original;}
  assert.equal(logs.length,1);
  assert.ok(logs.every(line=>!line.includes(sensitive)));
  assert.match(logs[0],/Falha no envio/);
});
