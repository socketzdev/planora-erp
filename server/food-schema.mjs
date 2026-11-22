// Version 18 extends the existing tenant foundation without creating a parallel auth system.
// Called inside initializeSchema's BEGIN IMMEDIATE transaction.
export function initializeFoodSchema(db, stamp) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE version=18').get()) return

  // SQLite CHECK lists cannot be altered directly. Rebuild the two small
  // membership tables atomically, retaining every existing invitation/role.
  db.exec([
    "CREATE TABLE company_memberships_food_v18 (",
    " company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,",
    " user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,",
    " permission TEXT NOT NULL CHECK(permission IN ('owner','member')),",
    " tenant_role TEXT NOT NULL DEFAULT 'viewer' CHECK(tenant_role IN ('owner','manager','waiter','cashier','courier','viewer')),",
    " created_at INTEGER NOT NULL, PRIMARY KEY(company_id,user_id));",
    "INSERT INTO company_memberships_food_v18(company_id,user_id,permission,tenant_role,created_at)",
    " SELECT company_id,user_id,permission,tenant_role,created_at FROM company_memberships;",
    "DROP TABLE company_memberships;",
    "ALTER TABLE company_memberships_food_v18 RENAME TO company_memberships;",
    "CREATE INDEX company_memberships_by_user ON company_memberships(user_id,company_id);",

    "CREATE TABLE company_invitations_food_v18 (",
    " token_hash TEXT PRIMARY KEY,",
    " company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,",
    " email TEXT NOT NULL COLLATE NOCASE,",
    " tenant_role TEXT NOT NULL CHECK(tenant_role IN ('owner','manager','waiter','cashier','courier')),",
    " invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,",
    " created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,",
    " revoked_at INTEGER, consumed_at INTEGER,",
    " accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL,",
    " owner_phone TEXT, owner_otp_hash TEXT, owner_otp_expires_at INTEGER,",
    " owner_otp_attempts INTEGER NOT NULL DEFAULT 0, owner_otp_sent_at INTEGER,",
    " owner_otp_window_start INTEGER, owner_otp_sends INTEGER NOT NULL DEFAULT 0);",
    "INSERT INTO company_invitations_food_v18",
    "(token_hash,company_id,email,tenant_role,invited_by,created_at,expires_at,revoked_at,consumed_at,accepted_by,",
    "owner_phone,owner_otp_hash,owner_otp_expires_at,owner_otp_attempts,owner_otp_sent_at,owner_otp_window_start,owner_otp_sends)",
    " SELECT token_hash,company_id,email,tenant_role,invited_by,created_at,expires_at,revoked_at,consumed_at,accepted_by,",
    "owner_phone,owner_otp_hash,owner_otp_expires_at,owner_otp_attempts,owner_otp_sent_at,owner_otp_window_start,owner_otp_sends",
    " FROM company_invitations;",
    "DROP TABLE company_invitations;",
    "ALTER TABLE company_invitations_food_v18 RENAME TO company_invitations;",
    "CREATE INDEX company_invitations_by_company ON company_invitations(company_id,created_at DESC);",
    "CREATE INDEX company_invitations_by_email ON company_invitations(company_id,email,consumed_at,revoked_at);"
  ].join('\n'))

  db.exec([
    "CREATE TABLE food_products (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, category_id TEXT NOT NULL,",
    " name TEXT NOT NULL, price_cents INTEGER NOT NULL CHECK(price_cents>0),",
    " active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at INTEGER NOT NULL,",
    " PRIMARY KEY(company_id,id),",
    " FOREIGN KEY(company_id,category_id) REFERENCES food_categories(company_id,id) ON DELETE CASCADE);",
    "CREATE INDEX food_products_by_category ON food_products(company_id,category_id,active,name);",
    "CREATE TABLE food_checks (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, table_id TEXT NOT NULL, guest_name TEXT NOT NULL,",
    " status TEXT NOT NULL CHECK(status IN ('open','closed')),",
    " opened_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,",
    " opened_at INTEGER NOT NULL, closed_at INTEGER,",
    " PRIMARY KEY(company_id,id),",
    " FOREIGN KEY(company_id,table_id) REFERENCES food_tables(company_id,id) ON DELETE CASCADE);",
    "CREATE UNIQUE INDEX food_one_open_check_per_table ON food_checks(company_id,table_id) WHERE status='open';",
    "CREATE INDEX food_checks_opened ON food_checks(company_id,status,opened_at);",
    "CREATE TABLE food_orders (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, check_id TEXT,",
    " channel TEXT NOT NULL CHECK(channel IN ('table','delivery')),",
    " customer_name TEXT NOT NULL, delivery_address TEXT,",
    " status TEXT NOT NULL CHECK(status IN ('confirmed','preparing','ready','dispatched','delivered','cancelled')),",
    " assigned_courier TEXT REFERENCES users(id) ON DELETE SET NULL,",
    " total_cents INTEGER NOT NULL CHECK(total_cents>0),",
    " created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,",
    " created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,",
    " PRIMARY KEY(company_id,id),",
    " FOREIGN KEY(company_id,check_id) REFERENCES food_checks(company_id,id) ON DELETE CASCADE);",
    "CREATE INDEX food_orders_by_status ON food_orders(company_id,status,created_at DESC);",
    "CREATE INDEX food_orders_by_courier ON food_orders(company_id,assigned_courier,status,created_at DESC);",
    "CREATE TABLE food_order_items (",
    " company_id TEXT NOT NULL, order_id TEXT NOT NULL, position INTEGER NOT NULL,",
    " product_id TEXT NOT NULL, name TEXT NOT NULL,",
    " quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),",
    " unit_price_cents INTEGER NOT NULL CHECK(unit_price_cents>0),",
    " PRIMARY KEY(company_id,order_id,position),",
    " FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE);",
    "CREATE TABLE food_operation_keys (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " operation_id TEXT NOT NULL, fingerprint TEXT NOT NULL,",
    " response_json TEXT NOT NULL, created_at INTEGER NOT NULL,",
    " PRIMARY KEY(company_id,operation_id));",
    "CREATE INDEX food_operation_keys_age ON food_operation_keys(company_id,created_at);",
    "CREATE TABLE food_print_settings (",
    " company_id TEXT PRIMARY KEY REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " paper_width_mm INTEGER NOT NULL DEFAULT 80 CHECK(paper_width_mm IN (58,80)),",
    " updated_at INTEGER NOT NULL, updated_by TEXT REFERENCES users(id) ON DELETE SET NULL);",
    "CREATE TABLE food_print_jobs (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, order_id TEXT NOT NULL,",
    " status TEXT NOT NULL CHECK(status IN ('queued','claimed','confirmed','failed','uncertain')),",
    " attempts INTEGER NOT NULL DEFAULT 0, claimed_by TEXT REFERENCES users(id) ON DELETE SET NULL,",
    " lease_until INTEGER, last_error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, confirmed_at INTEGER,",
    " PRIMARY KEY(company_id,id), UNIQUE(company_id,order_id),",
    " FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE);",
    "CREATE INDEX food_print_jobs_pending ON food_print_jobs(company_id,status,created_at);",
    "CREATE TABLE food_events (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,",
    " event TEXT NOT NULL, entity_id TEXT NOT NULL, details_json TEXT, created_at INTEGER NOT NULL,",
    " PRIMARY KEY(company_id,id));",
    "CREATE INDEX food_events_recent ON food_events(company_id,created_at DESC,id DESC);"
  ].join('\n'))

  db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(18,?,?)')
    .run('Planora Food roles, operational tickets, idempotency, print spool and audit',stamp)
}

export function initializeFoodPrintStart(db, stamp) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE version=21').get()) return
  db.exec('ALTER TABLE food_print_jobs ADD COLUMN started_at INTEGER')
  // Previous releases could open printing at any time during a claim.
  db.prepare("UPDATE food_print_jobs SET status='uncertain',last_error='LEGACY_PRINT_REVIEW',updated_at=? WHERE status='claimed'")
    .run(stamp)
  db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(21,?,?)')
    .run('Single authorization to start each Food print attempt',stamp)
}
