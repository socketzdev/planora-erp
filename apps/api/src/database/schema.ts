import { integer, pgTable } from 'drizzle-orm/pg-core';

export const foundationVersion = pgTable('foundation_version', {
  id: integer('id').primaryKey(),
  version: integer('version').notNull(),
});
