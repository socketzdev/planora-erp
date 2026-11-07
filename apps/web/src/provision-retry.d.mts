type Result = {kind:'ready';key:string} | {kind:'completed';key:string} | {kind:'mismatch'} | {kind:'other-user'} | {kind:'pending'};
export function prepareProvisionRetry(session:Storage,storage:Storage,storageKey:string,viewerId:string,locks:LockManager | null | undefined,startNew?:boolean):Promise<Result>;
export function finishProvisionRetry(session:Storage,storage:Storage,storageKey:string,viewerId:string,locks:LockManager | null | undefined,requestKey:string,outcome:'accepted' | 'conflict'):Promise<boolean>;
