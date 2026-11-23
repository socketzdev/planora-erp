export function initializeFoodServiceSchema(db, stamp) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE version=22').get()) return
  db.exec(`
    ALTER TABLE food_products ADD COLUMN print_station TEXT NOT NULL DEFAULT 'kitchen' CHECK(print_station IN ('kitchen','bar'));
    ALTER TABLE food_order_items ADD COLUMN print_station TEXT NOT NULL DEFAULT 'kitchen' CHECK(print_station IN ('kitchen','bar'));
    ALTER TABLE food_order_items ADD COLUMN note TEXT;
    ALTER TABLE food_orders ADD COLUMN delivery_zone TEXT;
    ALTER TABLE food_orders ADD COLUMN delivery_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK(delivery_fee_cents>=0);
    ALTER TABLE food_orders ADD COLUMN delivery_eta_at INTEGER;
    ALTER TABLE food_orders ADD COLUMN delivery_failure TEXT;
    ALTER TABLE food_orders ADD COLUMN delivery_failed_at INTEGER;
    ALTER TABLE food_orders ADD COLUMN delivery_returned_at INTEGER;
    ALTER TABLE food_payments ADD COLUMN share_id TEXT;

    CREATE TABLE food_print_jobs_v22 (
      company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, order_id TEXT NOT NULL,
      station TEXT NOT NULL DEFAULT 'all' CHECK(station IN ('all','kitchen','bar')),
      status TEXT NOT NULL CHECK(status IN ('queued','claimed','confirmed','failed','uncertain')),
      attempts INTEGER NOT NULL DEFAULT 0, claimed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      lease_until INTEGER, last_error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      confirmed_at INTEGER, started_at INTEGER,
      PRIMARY KEY(company_id,id), UNIQUE(company_id,order_id,station),
      FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE
    );
    INSERT INTO food_print_jobs_v22
      SELECT company_id,id,order_id,'all',status,attempts,claimed_by,lease_until,last_error,
        created_at,updated_at,confirmed_at,started_at FROM food_print_jobs;
    DROP TABLE food_print_jobs;
    ALTER TABLE food_print_jobs_v22 RENAME TO food_print_jobs;
    CREATE INDEX food_print_jobs_pending ON food_print_jobs(company_id,status,created_at);

    CREATE TABLE food_check_shares (
      company_id TEXT NOT NULL, check_id TEXT NOT NULL, id TEXT NOT NULL,
      label TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
      items_json TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      PRIMARY KEY(company_id,id),
      FOREIGN KEY(company_id,check_id) REFERENCES food_checks(company_id,id) ON DELETE CASCADE
    );
    CREATE INDEX food_check_shares_active ON food_check_shares(company_id,check_id,active);
    CREATE INDEX food_payments_by_share ON food_payments(company_id,share_id,voided_at);

    CREATE TABLE food_delivery_zones (
      company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, name TEXT NOT NULL, name_key TEXT NOT NULL,
      fee_cents INTEGER NOT NULL CHECK(fee_cents BETWEEN 0 AND 100000),
      eta_minutes INTEGER NOT NULL CHECK(eta_minutes BETWEEN 1 AND 300),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      PRIMARY KEY(company_id,id), UNIQUE(company_id,name_key)
    );
    CREATE INDEX food_orders_by_check ON food_orders(company_id,check_id,created_at,id);
  `)
  db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(22,?,?)')
    .run('Food service notes, print stations, check sharing and delivery areas',stamp)
}


// v24 adds optional, server-owned size variants without changing legacy product IDs
// or any historical ticket/consumption snapshot. Each size is its own product,
// price and inventory recipe. The label is snapshotted when the order is placed.
export function initializeFoodProductSizesSchema(db, stamp) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE version=24').get()) return
  db.exec(`
    ALTER TABLE food_products ADD COLUMN size TEXT
      CHECK(size IS NULL OR size IN ('P','M','G','GG','EGG'));
    CREATE UNIQUE INDEX food_products_unique_size
      ON food_products(company_id, category_id, name COLLATE NOCASE, size)
      WHERE size IS NOT NULL;
  `)
  db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(24,?,?)')
    .run('Optional food product sizes P M G GG EGG with per-size prices and atomic catalog rows',stamp)
}
