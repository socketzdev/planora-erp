import {qrcode} from './vendor/qrcode-generator.mjs';

export function parseTotpSetup(uri){
 if(typeof uri!=='string'||uri.length>1024)return null;
 let parsed;
 try{parsed=new URL(uri);}catch{return null;}
 if(parsed.protocol!=='otpauth:'||parsed.hostname!=='totp')return null;
 const allowed=new Set(['secret','issuer','digits','period','algorithm']);
 for(const key of parsed.searchParams.keys()){
  if(!allowed.has(key)||parsed.searchParams.getAll(key).length!==1)return null;
 }
 const secret=parsed.searchParams.get('secret');
 if(!secret||!/^[A-Z2-7]{16,128}=*$/i.test(secret))return null;
 if(parsed.searchParams.has('digits')&&parsed.searchParams.get('digits')!=='6')return null;
 if(parsed.searchParams.has('period')&&parsed.searchParams.get('period')!=='30')return null;
 if(parsed.searchParams.has('algorithm')&&!/^SHA1$/i.test(parsed.searchParams.get('algorithm')??''))return null;
 if(parsed.searchParams.get('issuer')!=='Planora')return null;
 return {uri:parsed.href,secret};
}
export function createTotpQrDataUrl(uri){
 const setup=parseTotpSetup(uri);
 if(!setup)throw Error('INVALID_TOTP_URI');
 const qr=qrcode(0,'M');qr.addData(setup.uri,'Byte');qr.make();
 return qr.createDataURL(5,14);
}
