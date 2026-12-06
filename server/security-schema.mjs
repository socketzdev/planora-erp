// Security schema v25 (homologation #66/#67 follow-ups; originally v24 on
// its branch, renumbered during homologation integration because pizza
// sizes keep v24 and the SSE/counter migration is v26). The version number
// is recorded in exactly one place, server/db-schema.mjs.
// Every step below is idempotent and safe to re-run on a database that
// already has v25, and on a regressed pre-v25 database.
//
// Contents:
// - mfa_recovery_requests: two-person MFA recovery workflow (#67).
// - api_rate_limits: fixed-window API rate-limit counters.
// - auth_audit hash chain: ip_address, user_agent, details_json,
//   prev_hash, entry_hash (see verifyAuthAuditChain in store.mjs).
// - tenant_audit retention: company_id becomes nullable with
//   ON DELETE SET NULL and company_id_retained keeps the original UUID,
//   so deleting a company no longer destroys its tenant audit trail.
export function initializeSecuritySchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mfa_recovery_requests (
      id TEXT PRIMARY KEY,
      target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      requested_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'executed', 'cancelled', 'expired')),
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      approved_at INTEGER,
      approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      executed_at INTEGER,
      executed_by TEXT
    );
    CREATE INDEX IF NOT EXISTS mfa_recovery_by_target
      ON mfa_recovery_requests(target_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS mfa_recovery_by_status
      ON mfa_recovery_requests(status, created_at DESC);
    CREATE TABLE IF NOT EXISTS api_rate_limits (
      bucket_hash TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      window_start INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS api_rate_limits_expiry ON api_rate_limits(window_start);
  `)

  const auditColumns = new Set(db.prepare('PRAGMA table_info(auth_audit)').all().map(row => row.name))
  for (const [name, sql] of [
    ['ip_address', 'ALTER TABLE auth_audit ADD COLUMN ip_address TEXT'],
    ['user_agent', 'ALTER TABLE auth_audit ADD COLUMN user_agent TEXT'],
    ['details_json', 'ALTER TABLE auth_audit ADD COLUMN details_json TEXT'],
    ['prev_hash', 'ALTER TABLE auth_audit ADD COLUMN prev_hash TEXT'],
    ['entry_hash', 'ALTER TABLE auth_audit ADD COLUMN entry_hash TEXT'],
  ]) if (!auditColumns.has(name)) db.exec(sql)

  // tenant_audit rebuild: SQLite cannot change a column's nullability or
  // ON DELETE action in place. Rebuild the table in the same transaction,
  // preserving every row; company_id_retained keeps the original company
  // UUID after the company row itself is deleted (SET NULL).
  const tenantColumns = new Set(db.prepare('PRAGMA table_info(tenant_audit)').all().map(row => row.name))
  if (!tenantColumns.has('company_id_retained')) {
    db.exec(`
      CREATE TABLE tenant_audit_v25 (
        id TEXT PRIMARY KEY,
        company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
        company_id_retained TEXT,
        actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        event TEXT NOT NULL,
        details_json TEXT,
        created_at INTEGER NOT NULL
      );
      INSERT INTO tenant_audit_v25 (id, company_id, company_id_retained, actor_id, event, details_json, created_at)
        SELECT id, company_id, company_id, actor_id, event, details_json, created_at FROM tenant_audit;
      DROP TABLE tenant_audit;
      ALTER TABLE tenant_audit_v25 RENAME TO tenant_audit;
      CREATE INDEX tenant_audit_by_company ON tenant_audit(company_id, created_at DESC, id DESC);
      CREATE INDEX tenant_audit_by_retained_company ON tenant_audit(company_id_retained, created_at DESC, id DESC);
    `)
  }
  // Every new tenant_audit row retains its company UUID at insert time,
  // so ON DELETE SET NULL on company_id never loses the link. Insert sites
  // do not need to pass company_id_retained explicitly.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS tenant_audit_retain_company
    AFTER INSERT ON tenant_audit
    FOR EACH ROW WHEN NEW.company_id_retained IS NULL AND NEW.company_id IS NOT NULL
    BEGIN
      UPDATE tenant_audit SET company_id_retained = NEW.company_id WHERE id = NEW.id;
    END;
  `)
}
