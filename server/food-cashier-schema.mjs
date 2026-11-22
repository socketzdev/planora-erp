// Manual food register v19. This is NOT an integration with a bank, card
// acquirer, Pix PSP or tax authority. Monetary values are integer centavos.
// All rows remain scoped to a single company and are managed transactionally.
export function initializeFoodCashierSchema(db, stamp) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE version=19').get()) return
  db.exec([
    "CREATE TABLE food_cash_shifts (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, opened_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,",
    " status TEXT NOT NULL CHECK(status IN ('open','closed')),",
    " opening_cash_cents INTEGER NOT NULL CHECK(opening_cash_cents BETWEEN 0 AND 1000000000),",
    " opened_at INTEGER NOT NULL,",
    " closed_by TEXT REFERENCES users(id) ON DELETE RESTRICT, closed_at INTEGER,",
    " expected_cash_cents INTEGER, counted_cash_cents INTEGER, difference_cents INTEGER,",
    " PRIMARY KEY(company_id,id),",
    " CHECK((status='open' AND closed_at IS NULL AND expected_cash_cents IS NULL AND counted_cash_cents IS NULL AND difference_cents IS NULL)",
    " OR (status='closed' AND closed_at IS NOT NULL AND closed_by IS NOT NULL AND expected_cash_cents IS NOT NULL AND counted_cash_cents IS NOT NULL AND difference_cents IS NOT NULL)));",
    "CREATE UNIQUE INDEX food_one_open_shift ON food_cash_shifts(company_id) WHERE status='open';",
    "CREATE INDEX food_cash_shifts_recent ON food_cash_shifts(company_id,opened_at DESC);",

    "CREATE TABLE food_payments (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, shift_id TEXT NOT NULL,",
    " target_type TEXT NOT NULL CHECK(target_type IN ('check','delivery')),",
    " check_id TEXT, order_id TEXT,",
    " method TEXT NOT NULL CHECK(method IN ('cash','pix','card')),",
    " amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 100000000),",
    " verification TEXT NOT NULL DEFAULT 'manual_operator_attestation' CHECK(verification='manual_operator_attestation'),",
    " external_reference TEXT, recorded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,",
    " recorded_at INTEGER NOT NULL, voided_at INTEGER, voided_by TEXT REFERENCES users(id) ON DELETE RESTRICT,",
    " void_reason TEXT, PRIMARY KEY(company_id,id),",
    " FOREIGN KEY(company_id,shift_id) REFERENCES food_cash_shifts(company_id,id) ON DELETE RESTRICT,",
    " FOREIGN KEY(company_id,check_id) REFERENCES food_checks(company_id,id) ON DELETE RESTRICT,",
    " FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE RESTRICT,",
    " CHECK((target_type='check' AND check_id IS NOT NULL AND order_id IS NULL)",
    " OR (target_type='delivery' AND order_id IS NOT NULL AND check_id IS NULL)),",
    " CHECK((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)",
    " OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL)));",
    "CREATE INDEX food_payments_check ON food_payments(company_id,check_id,voided_at);",
    "CREATE INDEX food_payments_delivery ON food_payments(company_id,order_id,voided_at);",
    "CREATE INDEX food_payments_shift ON food_payments(company_id,shift_id,method,voided_at);",
    "CREATE INDEX food_payments_recent ON food_payments(company_id,recorded_at DESC);",

    "CREATE TABLE food_cash_movements (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, shift_id TEXT NOT NULL,",
    " direction TEXT NOT NULL CHECK(direction IN ('in','out')),",
    " amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 100000000),",
    " reason TEXT NOT NULL CHECK(length(reason) BETWEEN 4 AND 120),",
    " actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,",
    " created_at INTEGER NOT NULL, PRIMARY KEY(company_id,id),",
    " FOREIGN KEY(company_id,shift_id) REFERENCES food_cash_shifts(company_id,id) ON DELETE RESTRICT);",
    "CREATE INDEX food_cash_movements_shift ON food_cash_movements(company_id,shift_id,created_at DESC);"
  ].join('\n'))
  db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(19,?,?)')
    .run('Manual cashier shifts, split payments, cash movements and auditable voids',stamp)
}
