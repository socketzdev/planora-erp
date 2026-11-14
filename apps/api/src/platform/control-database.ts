import { Pool } from 'pg';

// A separate login can execute only the narrow control-plane functions. It must
// address the same database as the authentication pool, with matching options.
export function controlDatabaseUrlAllowed(runtimeUrl: string, controlUrl: string, identityUrl?: string): boolean {
  try {
    const runtime = new URL(runtimeUrl); const control = new URL(controlUrl);
    const identity = identityUrl ? new URL(identityUrl) : null;
    const runtimeSecret = decodeURIComponent(runtime.password);
    const controlSecret = decodeURIComponent(control.password);
    const identitySecret = identity ? decodeURIComponent(identity.password) : null;
    const port = (value: URL) => value.port || '5432';
    const overrides = new Set(['user', 'password', 'host', 'hostaddr', 'port', 'dbname', 'database', 'service', 'options']);
    if ([...runtime.searchParams.keys(), ...control.searchParams.keys()].some(key => overrides.has(key.toLowerCase()))) return false;
    return ['postgres:', 'postgresql:'].includes(runtime.protocol) && runtime.protocol === control.protocol
      && runtime.username === 'planora_runtime' && control.username === 'planora_control'
      // Distinct role names are not enough if both accounts share one credential.
      // Reject empty secrets and Unix socket-style URLs: both roles must use the
      // same explicit PostgreSQL host, with independent nonempty passwords.
      && runtimeSecret.length > 0 && controlSecret.length > 0
      && runtimeSecret !== controlSecret
      && (!identity || (identity.username === 'planora_identity' && identitySecret !== null && identitySecret.length > 0
        && identitySecret !== controlSecret && identity.hostname === control.hostname
        && port(identity) === port(control) && identity.pathname === control.pathname))
      && runtime.hostname.length > 0 && runtime.hostname === control.hostname
      && port(runtime) === port(control)
      && runtime.pathname === control.pathname && runtime.pathname !== '/'
      && runtime.search === control.search && !runtime.hash && !control.hash;
  } catch { return false; }
}

export function createControlPool(runtimeUrl: string, controlUrl: string | undefined, identityUrl?: string): Pool | null {
  if (!controlUrl || !controlDatabaseUrlAllowed(runtimeUrl, controlUrl, identityUrl)) return null;
  const pool = new Pool({ connectionString: controlUrl, connectionTimeoutMillis: 5000, max: 3, statement_timeout: 5000, idle_in_transaction_session_timeout: 5000 });
  pool.on('error', () => { console.error('Conexão administrativa ao banco indisponível.'); });
  return pool;
}
