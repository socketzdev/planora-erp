import { PLAN_CATALOG } from './plan-catalog.mjs'
import { inTransaction } from './db-transaction.mjs'
import { initializeFoodCounterSchema } from './food-counter-schema.mjs'
import { initializeFoodProductSizesSchema, initializeFoodServiceSchema } from './food-service-schema.mjs'
import { initializeFoodPrintStart, initializeFoodSchema } from './food-schema.mjs'
import { initializeFoodCashierSchema } from './food-cashier-schema.mjs'
import { initializeFoodExpenseSchema } from './food-expense-schema.mjs'
import { initializeFoodInventorySchema } from './food-inventory-schema.mjs'
import { initializeSecuritySchema } from './security-schema.mjs'

export function initializeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
      created_at INTEGER NOT NULL,
      password_changed_at INTEGER NOT NULL,
      mfa_secret_cipher TEXT,
      mfa_pending_cipher TEXT,
      mfa_pending_until INTEGER,
      mfa_last_step INTEGER NOT NULL DEFAULT -1
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      idle_until INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS login_limits (
      bucket_hash TEXT PRIMARY KEY,
      failures INTEGER NOT NULL,
      window_start INTEGER NOT NULL,
      blocked_until INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS login_limits_expire ON login_limits(window_start);
    CREATE TABLE IF NOT EXISTS recovery_codes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      PRIMARY KEY (user_id, code_hash)
    );
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      phone TEXT,
      platform TEXT NOT NULL DEFAULT 'food' CHECK (platform IN ('food')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
      setup_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (setup_status IN ('not_configured', 'ready')),
      request_key TEXT,
      request_fingerprint TEXT,
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS companies_by_created ON companies(created_at);
    CREATE INDEX IF NOT EXISTS companies_by_status_created ON companies(status, created_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS company_settings (
      company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
      locale TEXT NOT NULL DEFAULT 'pt-BR',
      currency TEXT NOT NULL DEFAULT 'BRL',
      timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS admin_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      event TEXT NOT NULL,
      details_json TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS admin_audit_by_entity ON admin_audit(entity_type, entity_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS admin_audit_recent ON admin_audit(created_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auth_audit (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      event TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS audit_by_user_time ON auth_audit(user_id, created_at);
  `)
  const stamp = Date.now()
  const columns = db.prepare('PRAGMA table_info(users)').all()
  inTransaction(db, () => {
    if (!columns.some(column => column.name === 'role')) {
      db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'superadmin'))")
    }
    // v11: existing Superadmins retain their platform-owner privileges;
    // new administrative accounts receive an explicit, least-privilege role.
    if (!columns.some(column => column.name === 'platform_role')) {
      db.exec("ALTER TABLE users ADD COLUMN platform_role TEXT NOT NULL DEFAULT 'owner' CHECK(platform_role IN ('owner', 'admin', 'viewer'))")
    }
    // v7: verified WhatsApp phone plus bounded, single-use OTP challenges.
    const userFields = new Set(db.prepare('PRAGMA table_info(users)').all().map(row => row.name))
    if (!userFields.has('whatsapp_phone')) db.exec('ALTER TABLE users ADD COLUMN whatsapp_phone TEXT')
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_whatsapp_phone_unique ON users(whatsapp_phone) WHERE whatsapp_phone IS NOT NULL')
    db.exec(
      "CREATE TABLE IF NOT EXISTS whatsapp_challenges (" +
      "id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, " +
      "purpose TEXT NOT NULL CHECK (purpose IN ('link','login')), phone TEXT NOT NULL, " +
      "code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, " +
      "attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0)); " +
      "CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_challenge_user_purpose ON whatsapp_challenges(user_id,purpose); " +
      "CREATE INDEX IF NOT EXISTS whatsapp_challenge_phone ON whatsapp_challenges(purpose,phone); " +
      "CREATE INDEX IF NOT EXISTS whatsapp_challenge_expiry ON whatsapp_challenges(expires_at); " +
      "CREATE TABLE IF NOT EXISTS whatsapp_limits (bucket_hash TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL); " +
      "CREATE INDEX IF NOT EXISTS whatsapp_limits_expiry ON whatsapp_limits(window_start);"
    )
    // v9: distinguish which authenticated session approved a phone link.
    // Never store a raw browser session token or OTP in the database.
    const challengeColumns = new Set(db.prepare('PRAGMA table_info(whatsapp_challenges)').all().map(row => row.name))
    if (!challengeColumns.has('link_session_hash'))
      db.exec('ALTER TABLE whatsapp_challenges ADD COLUMN link_session_hash TEXT')
    // v8: durable OTP delivery outbox. Codes are AES-GCM encrypted at rest and
    // discarded after the provider accepts them. Reuse a pending challenge on
    // repeated requests instead of invalidating a slower, in-flight message.
    db.exec(`
      CREATE TABLE IF NOT EXISTS whatsapp_outbox (
        challenge_id TEXT PRIMARY KEY REFERENCES whatsapp_challenges(id) ON DELETE CASCADE,
        phone TEXT NOT NULL,
        ciphertext TEXT,
        status TEXT NOT NULL CHECK (status IN ('pending','sending','sent')),
        available_at INTEGER NOT NULL,
        locked_until INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS whatsapp_outbox_pending ON whatsapp_outbox(status,available_at);
    `)
    // Additive migrations for existing databases, not only fresh installations.
    const companyColumns = new Set(db.prepare('PRAGMA table_info(companies)').all().map(row => row.name))
    if (!companyColumns.has('setup_status')) db.exec("ALTER TABLE companies ADD COLUMN setup_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (setup_status IN ('not_configured', 'ready'))")
    if (!companyColumns.has('request_key')) db.exec('ALTER TABLE companies ADD COLUMN request_key TEXT')
    if (!companyColumns.has('request_fingerprint')) db.exec('ALTER TABLE companies ADD COLUMN request_fingerprint TEXT')
    const auditColumns = new Set(db.prepare('PRAGMA table_info(admin_audit)').all().map(row => row.name))
    if (!auditColumns.has('details_json')) db.exec('ALTER TABLE admin_audit ADD COLUMN details_json TEXT')
    // Foundation v4: no implicit memberships, no global tenant bypass.
    // Seeded exclusively via trusted administrative provisioning in a future step.
    db.exec(`
      CREATE TABLE IF NOT EXISTS company_memberships (
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        permission TEXT NOT NULL CHECK (permission IN ('owner', 'member')),
        created_at INTEGER NOT NULL,
        PRIMARY KEY (company_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS company_memberships_by_user
        ON company_memberships(user_id, company_id);
      CREATE TABLE IF NOT EXISTS tenant_audit (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
        actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        event TEXT NOT NULL,
        details_json TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS tenant_audit_by_company
        ON tenant_audit(company_id, created_at DESC, id DESC);
    `)

    // v5 is additive: keep v4 owner/member permission for compatibility with
    // existing databases; tenant_role holds the granular, company-scoped role.
    // Historical `member` rows become read-only viewers (never gain authority).
    const membershipColumns = new Set(db.prepare('PRAGMA table_info(company_memberships)').all().map(row => row.name))
    if (!membershipColumns.has('tenant_role')) {
      db.exec("ALTER TABLE company_memberships ADD COLUMN tenant_role TEXT NOT NULL DEFAULT 'viewer' CHECK (tenant_role IN ('owner','manager','waiter','cashier','viewer'))")
      db.exec("UPDATE company_memberships SET tenant_role = 'owner' WHERE permission = 'owner'")
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS company_invitations (
        token_hash TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        email TEXT NOT NULL COLLATE NOCASE,
        tenant_role TEXT NOT NULL CHECK (tenant_role IN ('owner','manager','waiter','cashier')),
        invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        revoked_at INTEGER,
        consumed_at INTEGER,
        accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS company_invitations_by_company
        ON company_invitations(company_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS company_invitations_by_email
        ON company_invitations(company_id, email, consumed_at, revoked_at);
    `)
    // v12: platform-admin invitations are separate from tenant invitations.
    // Only SHA-256 invite token hashes, OTP HMACs and invitation metadata persist.
    db.exec(
      "CREATE TABLE IF NOT EXISTS platform_admin_invitations (" +
      "token_hash TEXT PRIMARY KEY, email TEXT NOT NULL COLLATE NOCASE, " +
      "platform_role TEXT NOT NULL CHECK(platform_role IN ('owner','admin','viewer')), " +
      "phone TEXT, invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT, " +
      "created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, " +
      "revoked_at INTEGER, consumed_at INTEGER, accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL, " +
      "otp_hash TEXT, otp_expires_at INTEGER, otp_attempts INTEGER NOT NULL DEFAULT 0, " +
      "otp_sent_at INTEGER, otp_window_start INTEGER, otp_sends INTEGER NOT NULL DEFAULT 0); " +
      "CREATE INDEX IF NOT EXISTS platform_invites_by_email ON platform_admin_invitations(email,created_at DESC); " +
      "CREATE INDEX IF NOT EXISTS platform_invites_by_created ON platform_admin_invitations(created_at DESC);"
    )
    // v10: first-owner verified phone enrollment.
    const inviteColumns = new Set(db.prepare('PRAGMA table_info(company_invitations)').all().map(row => row.name))
    for (const [name, sql] of [
      ['owner_phone', 'ALTER TABLE company_invitations ADD COLUMN owner_phone TEXT'],
      ['owner_otp_hash', 'ALTER TABLE company_invitations ADD COLUMN owner_otp_hash TEXT'],
      ['owner_otp_expires_at', 'ALTER TABLE company_invitations ADD COLUMN owner_otp_expires_at INTEGER'],
      ['owner_otp_attempts', 'ALTER TABLE company_invitations ADD COLUMN owner_otp_attempts INTEGER NOT NULL DEFAULT 0'],
      ['owner_otp_sent_at', 'ALTER TABLE company_invitations ADD COLUMN owner_otp_sent_at INTEGER'],
      ['owner_otp_window_start', 'ALTER TABLE company_invitations ADD COLUMN owner_otp_window_start INTEGER'],
      ['owner_otp_sends', 'ALTER TABLE company_invitations ADD COLUMN owner_otp_sends INTEGER NOT NULL DEFAULT 0'],
    ]) if (!inviteColumns.has(name)) db.exec(sql)

    // v6: per-company workspace bootstrap and empty operational foundations.
    // Table and category data is never seeded with fictitious customers or inventory.
    db.exec(`
      CREATE TABLE IF NOT EXISTS company_provisioning (
        company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('pending','provisioning','ready','failed')),
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        updated_at INTEGER NOT NULL,
        ready_at INTEGER,
        error_code TEXT
      );
      CREATE TABLE IF NOT EXISTS food_workspaces (
        company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
        schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
        created_at INTEGER NOT NULL,
        provisioned_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT
      );
      CREATE TABLE IF NOT EXISTS food_categories (
        company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (company_id, id)
      );
      CREATE INDEX IF NOT EXISTS food_categories_order
        ON food_categories(company_id, sort_order, id);
      CREATE TABLE IF NOT EXISTS food_tables (
        company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        number INTEGER NOT NULL CHECK (number > 0),
        label TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (company_id, id),
        UNIQUE (company_id, number)
      );
    `)
    // v13: commercial subscriptions are separate from company operational status.
    // Never record a complimentary grant as a payment or an invoice.
    db.exec(`
      CREATE TABLE IF NOT EXISTS billing_subscriptions (
        company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
        plan_code TEXT NOT NULL CHECK(plan_code IN ('core','pro','prime')),
        status TEXT NOT NULL CHECK(status IN ('trialing','active','past_due','suspended','canceled')),
        source TEXT NOT NULL CHECK(source IN ('trial','courtesy','gateway')),
        period_end INTEGER NOT NULL,
        grace_until INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        updated_by TEXT REFERENCES users(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS billing_subscriptions_expiry
        ON billing_subscriptions(status,period_end);
      CREATE TABLE IF NOT EXISTS billing_events (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        event TEXT NOT NULL,
        details_json TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS billing_events_company
        ON billing_events(company_id,created_at DESC,id DESC);
      CREATE TABLE IF NOT EXISTS billing_actions (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        fingerprint TEXT NOT NULL,
        response_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS billing_invoices (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        provider_id TEXT NOT NULL UNIQUE,
        amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
        currency TEXT NOT NULL DEFAULT 'BRL' CHECK(currency='BRL'),
        status TEXT NOT NULL CHECK(status IN ('pending','paid','failed','refunded')),
        issued_at INTEGER NOT NULL,
        paid_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS billing_invoices_company
        ON billing_invoices(company_id,issued_at DESC);
    `)
    // v14: durable, idempotent recovery notices. These are queued, NOT sent.
    db.exec(`
      CREATE TABLE IF NOT EXISTS billing_recovery_notices (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK(kind IN ('expiry_soon','grace_period','access_suspended')),
        period_end INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','delivered','dismissed')),
        UNIQUE(company_id,kind,period_end)
      );
      CREATE INDEX IF NOT EXISTS billing_notices_by_status
        ON billing_recovery_notices(status,created_at);
    `)
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS companies_request_key ON companies(request_key)')
    db.exec("INSERT OR IGNORE INTO company_settings(company_id, locale, currency, timezone, created_at) SELECT id, 'pt-BR', 'BRL', 'America/Sao_Paulo', created_at FROM companies")
    const recorded = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(row => row.version))
    if (!recorded.has(1)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (1, ?, ?)')
        .run('Baseline: authentication, sessions, MFA and companies', stamp)
    }
    if (!recorded.has(2)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (2, ?, ?)')
        .run('Company status tracking, audit events and listing indexes', stamp)
    }
    if (!recorded.has(3)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (3, ?, ?)')
        .run('Idempotent company registration, setup tracking and status audit details', stamp)
    }
    if (!recorded.has(4)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (4, ?, ?)')
        .run('Explicit tenant membership boundaries and tenant-scoped audit', stamp)
    }
    if (!recorded.has(5)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (5, ?, ?)')
        .run('Company-scoped staff roles and one-time, hashed invitation records', stamp)
    }
    if (!recorded.has(6)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (6, ?, ?)')
        .run('Idempotent workspace bootstrap with company-scoped empty Food foundations', stamp)
    }
    if (!recorded.has(7)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (7, ?, ?)')
        .run('Verified WhatsApp phone, short-lived OTP and rate-limited login', stamp)
    }
    if (!recorded.has(8)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (8, ?, ?)')
        .run('Durable encrypted WhatsApp OTP outbox and idempotent send', stamp)
    }
    if (!recorded.has(9)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (9, ?, ?)')
        .run('Session-scoped idempotency for WhatsApp phone linking', stamp)
    }
    if (!recorded.has(10)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (10, ?, ?)')
        .run('Verified first-owner WhatsApp enrollment', stamp)
    }
    if (!recorded.has(11)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (11, ?, ?)')
        .run('Platform administrator team roles, owner-only management and audit', stamp)
    }
    if (!recorded.has(12)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (12, ?, ?)')
        .run('Short-lived administrator invitations and verified WhatsApp enrollment', stamp)
    }
    if (!recorded.has(13)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (13, ?, ?)')
        .run('Commercial subscription licenses, secure administrative actions and payment ledger', stamp)
    }
    if (!recorded.has(14)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (14, ?, ?)')
        .run('Recovery notice queue and bounded manual grace periods', stamp)
    }

    if (!recorded.has(15)) {
      // v15: immutable version snapshots protect historical contracts from edits.
      // SQLite cannot drop a CHECK constraint, so rebuild only this unused-by-FK
      // child table in the SAME transaction, preserving every existing row.
      db.exec(`
        CREATE TABLE billing_plans (
          code TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          current_version INTEGER NOT NULL DEFAULT 1 CHECK(current_version > 0),
          archived_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE billing_plan_versions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT NOT NULL REFERENCES billing_plans(code) ON DELETE RESTRICT,
          version INTEGER NOT NULL CHECK(version > 0),
          monthly_cents INTEGER NOT NULL CHECK(monthly_cents >= 100),
          annual_cents INTEGER NOT NULL CHECK(annual_cents >= 100),
          max_users INTEGER NOT NULL CHECK(max_users >= 1),
          max_terminals INTEGER NOT NULL CHECK(max_terminals >= 1),
          locations INTEGER NOT NULL CHECK(locations >= 1),
          features_json TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(code,version)
        );
      `)
      const seedPlan = db.prepare(
        'INSERT INTO billing_plans(code,name,current_version,created_at,updated_at) VALUES(?,?,1,?,?)'
      )
      const seedVersion = db.prepare(
        'INSERT INTO billing_plan_versions(code,version,monthly_cents,annual_cents,max_users,max_terminals,locations,features_json,created_at) ' +
        'VALUES(?,1,?,?,?,?,?,?,?)'
      )
      for (const plan of PLAN_CATALOG) {
        seedPlan.run(plan.code,plan.name,stamp,stamp)
        seedVersion.run(plan.code,plan.monthlyCents,plan.annualCents,
          plan.maxUsers,plan.maxTerminals,plan.locations,JSON.stringify(plan.features),stamp)
      }
      db.exec(`
        ALTER TABLE billing_subscriptions RENAME TO billing_subscriptions_v13_backup;
        CREATE TABLE billing_subscriptions (
          company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
          plan_code TEXT NOT NULL REFERENCES billing_plans(code) ON DELETE RESTRICT,
          plan_version_id INTEGER NOT NULL REFERENCES billing_plan_versions(id) ON DELETE RESTRICT,
          status TEXT NOT NULL CHECK(status IN ('trialing','active','past_due','suspended','canceled')),
          source TEXT NOT NULL CHECK(source IN ('trial','courtesy','gateway')),
          period_end INTEGER NOT NULL,
          grace_until INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          updated_by TEXT REFERENCES users(id) ON DELETE SET NULL
        );
        INSERT INTO billing_subscriptions
          (company_id,plan_code,plan_version_id,status,source,period_end,grace_until,created_at,updated_at,updated_by)
        SELECT old.company_id,old.plan_code,
          (SELECT id FROM billing_plan_versions WHERE code=old.plan_code AND version=1),
          old.status,old.source,old.period_end,old.grace_until,old.created_at,old.updated_at,old.updated_by
        FROM billing_subscriptions_v13_backup old;
        DROP TABLE billing_subscriptions_v13_backup;
        CREATE INDEX billing_subscriptions_expiry ON billing_subscriptions(status,period_end);
      `)
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES(15,?,?)')
        .run('Versioned plan catalog and grandfathered contract snapshot migration',stamp)
    }
    if (!recorded.has(16)) {
      // A durable, strictly per-recipient Superadmin inbox. The event key
      // prevents retries/workers from delivering the same event twice.
      db.exec(`
        CREATE TABLE IF NOT EXISTS platform_notifications (
          id TEXT PRIMARY KEY,
          recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          event_key TEXT NOT NULL,
          category TEXT NOT NULL CHECK(category IN ('companies','team','billing','security')),
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          href TEXT,
          created_at INTEGER NOT NULL,
          read_at INTEGER,
          archived_at INTEGER,
          UNIQUE(recipient_id,event_key)
        );
        CREATE INDEX IF NOT EXISTS platform_notifications_inbox
          ON platform_notifications(recipient_id,archived_at,created_at DESC,id DESC);
        CREATE INDEX IF NOT EXISTS platform_notifications_unread
          ON platform_notifications(recipient_id,read_at,archived_at);
        CREATE TABLE IF NOT EXISTS platform_notification_preferences (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          companies_enabled INTEGER NOT NULL DEFAULT 1 CHECK(companies_enabled IN (0,1)),
          team_enabled INTEGER NOT NULL DEFAULT 1 CHECK(team_enabled IN (0,1)),
          billing_enabled INTEGER NOT NULL DEFAULT 1 CHECK(billing_enabled IN (0,1)),
          updated_at INTEGER NOT NULL
        );
      `)
      db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(16,?,?)')
        .run('Persistent private Superadmin notifications, delivery deduplication and preferences',stamp)
    }
    if (!recorded.has(17)) {
      // Visual identity is separate from the small company rows used by lists.
      // Only explicit Superadmin details requests retrieve image data.
      db.exec(`
        CREATE TABLE IF NOT EXISTS company_branding (
          company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
          logo_data TEXT,
          banner_data TEXT,
          description TEXT NOT NULL DEFAULT '',
          website TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL
        );
      `)
      db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(17,?,?)')
        .run('Persistent company profile branding with validated image data',stamp)
    }
    initializeFoodSchema(db,stamp)
    initializeFoodCashierSchema(db,stamp)
    initializeFoodInventorySchema(db,stamp)
    initializeFoodPrintStart(db,stamp)
    initializeFoodServiceSchema(db,stamp)
    initializeFoodExpenseSchema(db,stamp)
    initializeFoodProductSizesSchema(db,stamp)
    // v25 (security, renumbered during homologation integration; originally
    // v24 on its branch, colliding with pizza sizes v24): two-person MFA
    // recovery, API rate-limit counters, auth-audit hash chain and
    // tenant-audit retention on company delete.
    initializeSecuritySchema(db)
    if (!recorded.has(25)) {
      db.prepare('INSERT INTO schema_migrations(version, description, applied_at) VALUES (25, ?, ?)')
        .run('Two-person MFA recovery, API rate-limit counters, auth-audit hash chain and tenant-audit retention', stamp)
    }
  })
  // v26 (counter, renumbered during homologation integration; originally
  // v24 on its branch) rebuilds two parent tables with foreign_keys OFF, which is a no-op
  // inside a transaction, so it runs in its own transaction after the main
  // schema transaction above.
  initializeFoodCounterSchema(db,stamp)
}
