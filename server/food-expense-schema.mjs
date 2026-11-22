// Food v23: manual business expenses, company scoped and not bank verified.
// All costs are integers in centavos. Never infer COGS from product prices.
export function initializeFoodExpenseSchema(db,stamp) {
  if(db.prepare('SELECT 1 FROM schema_migrations WHERE version=23').get())return
  db.exec(`
    CREATE TABLE IF NOT EXISTS food_expenses (
      company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('supplies','rent','staff','utilities','other')),
      amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 100000000),
      occurred_at INTEGER NOT NULL,
      recorded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at INTEGER NOT NULL,
      PRIMARY KEY(company_id,id)
    );
    CREATE INDEX IF NOT EXISTS food_expenses_period
      ON food_expenses(company_id,occurred_at DESC,id DESC);
  `)
  db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(23,?,?)')
    .run('Tenant-scoped manually recorded Food operating expenses',stamp)
}
