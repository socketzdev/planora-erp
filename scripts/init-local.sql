-- Apenas para uma instância PostgreSQL nova e isolada, nunca produção.
CREATE ROLE planora_migration LOGIN PASSWORD 'local_migration_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_runtime LOGIN PASSWORD 'local_runtime_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE planora_dev OWNER planora_migration;
CREATE DATABASE planora_test OWNER planora_migration;
\connect planora_dev
GRANT USAGE ON SCHEMA public TO planora_runtime;
\connect planora_test
GRANT USAGE ON SCHEMA public TO planora_runtime;
