export function provisionWorkerConfig(connectionString: string | undefined, interval: string | undefined): {connectionString:string;intervalMs:number} | null {
  if (!connectionString) return null;
  try {
    const parsed=new URL(connectionString);
    const overrides=new Set(['user','password','host','hostaddr','port','dbname','database','service','options']);
    if (!['postgres:','postgresql:'].includes(parsed.protocol) || parsed.username!=='planora_worker' || !parsed.hostname || parsed.pathname.length<2 || parsed.hash || [...parsed.searchParams.keys()].some(key=>overrides.has(key.toLowerCase()))) return null;
    const intervalMs=interval === undefined ? 2000 : Number(interval);
    if (!Number.isInteger(intervalMs) || intervalMs<250 || intervalMs>60000) return null;
    return {connectionString,intervalMs};
  } catch { return null; }
}

// Pruning is done only by the dedicated worker, with a minimum 14-day SQL safety window.
export function foodEventMaintenanceConfig(days:string|undefined,interval:string|undefined):{retentionDays:number;intervalMs:number;batchSize:number}|null{
 const retentionDays=days===undefined?15:Number(days);
 const intervalMs=interval===undefined?3600000:Number(interval);
 if(!Number.isInteger(retentionDays)||retentionDays<15||retentionDays>90||
    !Number.isInteger(intervalMs)||intervalMs<900000||intervalMs>86400000)return null;
 return {retentionDays,intervalMs,batchSize:1000};
}
