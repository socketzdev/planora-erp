// Food v20: integer-unit ingredient ledger. Executed within initializeSchema's
// existing schema transaction, after v18 (orders) and v19 (cashier).
export function initializeFoodInventorySchema(db, stamp) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE version=20').get()) return

  db.exec([
    "CREATE TABLE food_stock_items (",
    " company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,",
    " id TEXT NOT NULL, name TEXT NOT NULL,",
    " unit TEXT NOT NULL CHECK(unit IN ('g','ml','un')),",
    " quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity>=0),",
    " minimum_quantity INTEGER NOT NULL DEFAULT 0 CHECK(minimum_quantity>=0),",
    " active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),",
    " created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,",
    " PRIMARY KEY(company_id,id));",
    "CREATE UNIQUE INDEX food_stock_items_name_unique ON food_stock_items(company_id,name COLLATE NOCASE);",
    "CREATE INDEX food_stock_items_low ON food_stock_items(company_id,active,quantity,minimum_quantity);",

    "CREATE TABLE food_product_ingredients (",
    " company_id TEXT NOT NULL,",
    " product_id TEXT NOT NULL, stock_item_id TEXT NOT NULL,",
    " quantity_per_unit INTEGER NOT NULL CHECK(quantity_per_unit BETWEEN 1 AND 100000000),",
    " created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,",
    " PRIMARY KEY(company_id,product_id,stock_item_id),",
    " FOREIGN KEY(company_id,product_id) REFERENCES food_products(company_id,id) ON DELETE CASCADE,",
    " FOREIGN KEY(company_id,stock_item_id) REFERENCES food_stock_items(company_id,id) ON DELETE CASCADE);",
    "CREATE INDEX food_product_ingredients_stock ON food_product_ingredients(company_id,stock_item_id);",

    "CREATE TABLE food_order_consumptions (",
    " company_id TEXT NOT NULL, order_id TEXT NOT NULL, stock_item_id TEXT NOT NULL,",
    " quantity INTEGER NOT NULL CHECK(quantity>0),",
    " PRIMARY KEY(company_id,order_id,stock_item_id),",
    " FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE,",
    " FOREIGN KEY(company_id,stock_item_id) REFERENCES food_stock_items(company_id,id) ON DELETE CASCADE);",

    "CREATE TABLE food_stock_movements (",
    " company_id TEXT NOT NULL, id TEXT NOT NULL,",
    " stock_item_id TEXT NOT NULL, delta INTEGER NOT NULL CHECK(delta!=0),",
    " reason TEXT NOT NULL CHECK(reason IN ('purchase','correction','waste','sale','cancel_return')),",
    " order_id TEXT, actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,",
    " note TEXT, created_at INTEGER NOT NULL,",
    " PRIMARY KEY(company_id,id),",
    " FOREIGN KEY(company_id,stock_item_id) REFERENCES food_stock_items(company_id,id) ON DELETE CASCADE,",
    " FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE);",
    "CREATE INDEX food_stock_movements_recent ON food_stock_movements(company_id,created_at DESC);",
    "CREATE INDEX food_stock_movements_item ON food_stock_movements(company_id,stock_item_id,created_at DESC);",
    "CREATE INDEX food_stock_movements_order ON food_stock_movements(company_id,order_id);",
    "CREATE INDEX food_orders_by_created_for_reports ON food_orders(company_id,created_at DESC);"
  ].join('\n'))

  db.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(20,?,?)')
    .run('Ingredient inventory, per-product recipes, order consumption snapshots and ledgers',stamp)
}
