export function preparePendingFingerprint(storage:Pick<Storage,'getItem'|'setItem'>,namespace:'delivery'|'reservation',scope:string,payload:string,newKey:()=>string,subtle?:SubtleCrypto):Promise<{key:string;replayed:boolean}>;
export function clearPendingFingerprint(storage:Pick<Storage,'getItem'|'removeItem'>,namespace:'delivery'|'reservation',scope:string,key:string):boolean;
export function hasPendingFingerprint(storage:Pick<Storage,'getItem'>,namespace:'delivery'|'reservation',scope:string):boolean;
