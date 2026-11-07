type Attempt = {key:string;hash:string;viewerId:string};
export function readCompanyAttempt(storage: Storage, storageKey: string): Attempt | null;
export function findCompanyAttempt(session: Storage, storage: Storage, storageKey: string, viewerId:string): Attempt | null;
export function prepareCompanyAttempt(storage: Storage, storageKey: string, payload: string, viewerId: string, locks?: LockManager | null, session?: Storage, startNew?: boolean): Promise<{kind:'ready'; key:string} | {kind:'completed';key:string} | {kind:'mismatch'} | {kind:'other-user'}>;
export function prepareCompanyAttempt(storage: Storage, storageKey: string, payload: string, viewerId: string, locks: LockManager | null | undefined, session: Storage, startNew: boolean, requireFresh: true): Promise<{kind:'ready';key:string} | {kind:'completed';key:string} | {kind:'mismatch'} | {kind:'other-user'} | {kind:'pending'}>;
export function finishCompanyAttempt(session:Storage, storage:Storage, storageKey:string, expected:{key:string;viewerId:string}, completed:boolean, locks?:LockManager | null): Promise<boolean>;
