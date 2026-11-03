import { prepareCompanyAttempt, finishCompanyAttempt } from './company-attempt.mjs';

export function prepareProvisionRetry(session,storage,storageKey,viewerId,locks,startNew=false) {
  return prepareCompanyAttempt(storage,storageKey,'provision-retry',viewerId,locks,session,startNew,true);
}

export function finishProvisionRetry(session,storage,storageKey,viewerId,locks,requestKey,outcome) {
  if (outcome!=='accepted') return Promise.resolve(false);
  return finishCompanyAttempt(session,storage,storageKey,{key:requestKey,viewerId},true,locks);
}
