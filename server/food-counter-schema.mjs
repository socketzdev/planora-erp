// Food v26 (counter POS; originally v24 on its branch, renumbered during
// homologation integration — pizza sizes keep v24, security is v25): the 'counter' channel on food_orders and the
// 'counter' payment target on food_payments. SQLite cannot alter a CHECK
// list, so both parent tables are rebuilt. Dropping a parent with FKs on
// would cascade-delete order items, print jobs, payments, consumptions and
// stock movements, so the rebuild runs in its OWN transaction AFTER
// initializeSchema's transaction, with foreign_keys OFF (the pragma is a
// no-op inside a transaction). A failed foreign_key_check throws inside the
// transaction, rolls everything back and v26 is never recorded.
//
import { inTransaction } from './db-transaction.mjs'

const FOOD_ORDERS_COLUMNS =
  'company_id,id,check_id,channel,customer_name,delivery_address,status,assigned_courier,' +
  'total_cents,created_by,created_at,updated_at,delivery_zone,delivery_fee_cents,delivery_eta_at,' +
  'delivery_failure,delivery_failed_at,delivery_returned_at'
const FOOD_PAYMENTS_COLUMNS =
  'company_id,id,shift_id,target_type,check_id,order_id,method,amount_cents,verification,' +
  'external_reference,recorded_by,recorded_at,voided_at,voided_by,void_reason,share_id'

export function initializeFoodCounterSchema(db, stamp) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE version=26').get()) return
  db.exec('PRAGMA foreign_keys=OFF')
  try {
    inTransaction(db, () => {
      db.exec(`
        CREATE TABLE food_orders_new (
          company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
          id TEXT NOT NULL, check_id TEXT,
          channel TEXT NOT NULL CHECK(channel IN ('table','delivery','counter')),
          customer_name TEXT NOT NULL, delivery_address TEXT,
          status TEXT NOT NULL CHECK(status IN ('confirmed','preparing','ready','dispatched','delivered','cancelled')),
          assigned_courier TEXT REFERENCES users(id) ON DELETE SET NULL,
          total_cents INTEGER NOT NULL CHECK(total_cents>0),
          created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
          delivery_zone TEXT,
          delivery_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK(delivery_fee_cents>=0),
          delivery_eta_at INTEGER,
          delivery_failure TEXT,
          delivery_failed_at INTEGER,
          delivery_returned_at INTEGER,
          PRIMARY KEY(company_id,id),
          FOREIGN KEY(company_id,check_id) REFERENCES food_checks(company_id,id) ON DELETE CASCADE
        );
        INSERT INTO food_orders_new (${FOOD_ORDERS_COLUMNS})
          SELECT ${FOOD_ORDERS_COLUMNS} FROM food_orders;
        DROP TABLE food_orders;
        ALTER TABLE food_orders_new RENAME TO food_orders;
        CREATE INDEX food_orders_by_status ON food_orders(company_id,status,created_at DESC);
        CREATE INDEX food_orders_by_courier ON food_orders(company_id,assigned_courier,status,created_at DESC);
        CREATE INDEX food_orders_by_check ON food_orders(company_id,check_id,created_at,id);
        CREATE INDEX food_orders_by_created_for_reports ON food_orders(company_id,created_at DESC);
      `)
      db.exec(`
        CREATE TABLE food_payments_new (
          company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
          id TEXT NOT NULL, shift_id TEXT NOT NULL,
          target_type TEXT NOT NULL CHECK(target_type IN ('check','delivery','counter')),
          check_id TEXT, order_id TEXT,
          method TEXT NOT NULL CHECK(method IN ('cash','pix','card')),
          amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 100000000),
          verification TEXT NOT NULL DEFAULT 'manual_operator_attestation' CHECK(verification='manual_operator_attestation'),
          external_reference TEXT, recorded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          recorded_at INTEGER NOT NULL, voided_at INTEGER, voided_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
          void_reason TEXT, share_id TEXT, PRIMARY KEY(company_id,id),
          FOREIGN KEY(company_id,shift_id) REFERENCES food_cash_shifts(company_id,id) ON DELETE CASCADE,
          FOREIGN KEY(company_id,check_id) REFERENCES food_checks(company_id,id) ON DELETE CASCADE,
          FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE,
          CHECK((target_type='check' AND check_id IS NOT NULL AND order_id IS NULL)
            OR (target_type='delivery' AND order_id IS NOT NULL AND check_id IS NULL)
            OR (target_type='counter' AND order_id IS NOT NULL AND check_id IS NULL)),
          CHECK((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
            OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL))
        );
        INSERT INTO food_payments_new (${FOOD_PAYMENTS_COLUMNS})
          SELECT ${FOOD_PAYMENTS_COLUMNS} FROM food_payments;
        DROP TABLE food_payments;
        ALTER TABLE food_payments_new RENAME TO food_payments;
        CREATE INDEX food_payments_check ON food_payments(company_id,check_id,voided_at);
        CREATE INDEX food_payments_delivery ON food_payments(company_id,order_id,voided_at);
        CREATE INDEX food_payments_shift ON food_payments(company_id,shift_id,method,voided_at);
        CREATE INDEX food_payments_recent ON food_payments(company_id,recorded_at DESC);
        CREATE INDEX food_payments_by_share ON food_payments(company_id,share_id,voided_at);
      `)
      const violations = db.prepare('PRAGMA foreign_key_check').all()
      if (violations.length)
        throw new Error('Food v26 rebuild failed foreign_key_check: ' + JSON.stringify(violations.slice(0, 5)))
      db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(26,?,?)')
        .run('Counter POS channel and counter cashier payments', stamp)
    })
  } finally {
    db.exec('PRAGMA foreign_keys=ON')
  }
}
