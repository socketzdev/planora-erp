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
