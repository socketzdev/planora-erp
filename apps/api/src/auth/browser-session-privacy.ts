import type { BetterAuthPlugin } from 'better-auth';
import { createAuthMiddleware } from 'better-auth/api';

const paths=new Set(['/sign-in/email','/sign-in/social','/get-session','/list-sessions','/two-factor/verify-totp','/change-password']);
function record(value:unknown):value is Record<string,unknown> {
  return value!==null && typeof value==='object' && Object.getPrototypeOf(value)===Object.prototype;
}
function withoutToken(value:unknown):unknown {
  if (!record(value) || !Object.hasOwn(value,'token')) return value;
  const copy={...value}; delete copy.token; return copy;
}
function browserResponse(path:string,body:unknown):unknown {
  if (path==='/list-sessions' && Array.isArray(body)) {
    const cleaned=body.map(withoutToken);
    return cleaned.some((value,index)=>value!==body[index]) ? cleaned : body;
  }
  if (!record(body)) return body;
  let cleaned=withoutToken(body);
  if (path==='/get-session' && record(cleaned)) {
    const session=withoutToken(cleaned.session);
    if (session!==cleaned.session) cleaned={...cleaned,session};
  }
  return cleaned;
}

export const browserSessionPrivacy:BetterAuthPlugin={
  id:'planora-browser-session-privacy',
  hooks:{after:[{
    matcher:context=>Boolean(context.request && context.path && paths.has(context.path)),
    handler:createAuthMiddleware(async context=>{
      const current=context.context.returned;
      const cleaned=browserResponse(context.path,current);
      if (cleaned===current) return;
      context.setHeader('cache-control','no-store');
      return context.json(cleaned as Record<string,unknown>);
    }),
  }]},
};
