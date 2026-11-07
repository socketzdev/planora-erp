const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const scopeOf = key => key.split(':actor:')[0];
function withLock(locks, operation) {
  if (!locks || typeof locks.request !== 'function') throw new Error('Coordenação entre abas indisponível.');
  return locks.request('planora.company.attempts', operation);
}
export function readCompanyAttempt(storage, storageKey) {
  const saved = storage.getItem(storageKey);
  if (saved === null) return null;
  let attempt;
  try { attempt = JSON.parse(saved); } catch { throw new Error('Tentativa anterior ilegível.'); }
  if (!attempt || typeof attempt !== 'object' || !uuid.test(attempt.key ?? '') || !/^[0-9a-f]{64}$/.test(attempt.hash ?? '') ||
      typeof attempt.viewerId !== 'string' || !attempt.viewerId || attempt.viewerId.length > 128) throw new Error('Tentativa anterior ilegível.');
  return {key:attempt.key, hash:attempt.hash, viewerId:attempt.viewerId};
}

// Prefer this tab's reference. Old unscoped records remain recoverable without
// overwriting a different attempt already present in shared storage.
export function findCompanyAttempt(session, storage, storageKey, viewerId) {
  const scope=scopeOf(storageKey);
  for (const [source,key] of [[session,storageKey],[session,scope],[storage,storageKey],[storage,scope]]) {
    const record=readCompanyAttempt(source,key);
    if (record?.viewerId===viewerId) return record;
  }
  return null;
}

export async function prepareCompanyAttempt(storage, storageKey, payload, viewerId, locks=globalThis.navigator?.locks, session=storage, startNew=false, requireFresh=false) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  return withLock(locks, () => {
    const tabRecord=readCompanyAttempt(session,storageKey), sharedRecord=readCompanyAttempt(storage,storageKey);
    if ((tabRecord && tabRecord.viewerId!==viewerId) || (sharedRecord && sharedRecord.viewerId!==viewerId)) return {kind:'other-user'};
    let saved=findCompanyAttempt(session,storage,storageKey,viewerId);
    if (saved && saved.hash !== hash) return {kind:'mismatch'};
    if (typeof viewerId !== 'string' || !viewerId || viewerId.length > 128) throw new Error('Operador inválido.');
    const history=readCompanyAttempt(storage,`${storageKey}:completed:${hash}`);
    if (requireFresh && startNew && saved && history?.viewerId===viewerId && history.key===saved.key && history.hash===saved.hash) {
      const scope=scopeOf(storageKey);
      for (const [source,key] of [[session,storageKey],[session,scope],[storage,storageKey],[storage,scope]]) {
        const candidate=readCompanyAttempt(source,key);
        if (candidate?.key===saved.key && candidate.viewerId===viewerId && candidate.hash===hash) {
          source.removeItem(key);
          if (source.getItem(key)!==null) throw new Error('Não foi possível confirmar a referência anterior.');
        }
      }
      saved=findCompanyAttempt(session,storage,storageKey,viewerId);
      if (saved && saved.hash!==hash) return {kind:'mismatch'};
    }
    if (requireFresh && startNew && saved) return {kind:'pending'};
    if (!saved && history?.viewerId===viewerId && !startNew) return {kind:'completed',key:history.key};
    const attempt=saved ?? {key:crypto.randomUUID(),hash,viewerId};
    const record=JSON.stringify(attempt);
    session.setItem(storageKey,record);
    if (session.getItem(storageKey)!==record) throw new Error('Referência da tentativa não foi armazenada.');
    if (!readCompanyAttempt(storage,storageKey)) {
      storage.setItem(storageKey,record);
      if (storage.getItem(storageKey)!==record) throw new Error('Referência da tentativa não foi armazenada.');
    }
    return {kind:'ready',key:attempt.key};
  });
}

// On confirmed success keep an opaque receipt, so another tab with a lost
// response (or a closed tab) can reuse the same key for identical data.
export async function finishCompanyAttempt(session, storage, storageKey, expected, completed, locks=globalThis.navigator?.locks) {
  return withLock(locks, () => {
    const scope=scopeOf(storageKey);
    const candidates=[[session,storageKey],[session,scope],[storage,storageKey],[storage,scope]];
    const matches=[];
    for (const [source,key] of candidates) {
      const record=readCompanyAttempt(source,key);
      if (record && record.key===expected.key && record.viewerId===expected.viewerId) matches.push({source,key,record});
    }
    if (completed && matches.length) {
      const prefix=`${storageKey}:completed:`, historyKey=`${prefix}${matches[0].record.hash}`;
      const marker=`:actor:${encodeURIComponent(expected.viewerId)}:completed:`;
      const old=[];
      for (let i=0;i<storage.length;i++) {
        const key=storage.key(i);
        if (key?.startsWith('planora.company.') && key.includes(marker) && key!==historyKey) {
          try { const value=JSON.parse(storage.getItem(key) ?? '{}'); old.push({key,at:typeof value.completedAt==='number' ? value.completedAt : 0}); }
          catch { old.push({key,at:0}); }
        }
      }
      old.sort((a,b)=>a.at-b.at);
      while (old.length>=100) storage.removeItem(old.shift().key);
      const record=JSON.stringify({...matches[0].record,completedAt:Date.now()});
      for (;;) {
        try { storage.setItem(historyKey,record); break; }
        catch (error) {
          if (error?.name !== 'QuotaExceededError' || !old.length) throw error;
          storage.removeItem(old.shift().key);
        }
      }
      if (storage.getItem(historyKey)!==record) throw new Error('Não foi possível guardar o comprovante.');
    }
    for (const match of matches) match.source.removeItem(match.key);
    return matches.length>0;
  });
}
