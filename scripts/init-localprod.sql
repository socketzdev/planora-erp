-- EXCLUSIVELY a fresh PostgreSQL instance reserved for local-only production-mode use.
-- NEVER apply to an existing planora_dev, planora_test, hosting or customer cluster.
-- Usage: psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f scripts/init-localprod.sql
-- No static passwords: psql prompts interactively after the setup completes.
\set ON_ERROR_STOP on

SELECT (
  current_database()='postgres'
  AND (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
  AND NOT EXISTS(SELECT 1 FROM pg_database WHERE datname='planora_localprod')
  AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=ANY(ARRAY[
    'planora_runtime','planora_identity','planora_control','planora_worker',
    'planora_migration','planora_recovery_a','planora_recovery_b','planora_backup'
  ]))
)::text AS safe_to_create \gset
\if :safe_to_create
  \echo 'Initializing a NEW dedicated PostgreSQL local-production cluster.'
\else
  \echo 'REFUSED: this must be a fresh, dedicated cluster with no Planora roles or local-production database.'
  \quit 3
\endif

CREATE ROLE planora_migration LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_identity LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_control LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_worker LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_recovery_a LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_recovery_b LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
-- Backup has a separate highly sensitive identity; NEVER grant it to the API.
CREATE ROLE planora_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
GRANT pg_read_all_data TO planora_backup;
ALTER ROLE planora_control SET statement_timeout='5s';
ALTER ROLE planora_control SET idle_in_transaction_session_timeout='5s';
ALTER ROLE planora_worker SET statement_timeout='5s';
ALTER ROLE planora_worker SET idle_in_transaction_session_timeout='5s';
ALTER ROLE planora_recovery_a SET statement_timeout='5s';
ALTER ROLE planora_recovery_b SET statement_timeout='5s';
CREATE DATABASE planora_localprod OWNER planora_migration;
REVOKE CONNECT ON DATABASE planora_localprod FROM PUBLIC;
GRANT CONNECT ON DATABASE planora_localprod TO
  planora_migration,planora_runtime,planora_identity,planora_control,
  planora_worker,planora_recovery_a,planora_recovery_b,planora_backup;
\connect planora_localprod
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO
  planora_runtime,planora_identity,planora_control,planora_worker,
  planora_recovery_a,planora_recovery_b;

\echo 'Assign a DIFFERENT strong secret (at least 16 characters) for each role.'
\echo 'Each following psql password prompt is interactive: nothing is printed to Git or SQL.'
\password planora_migration
\password planora_runtime
\password planora_identity
\password planora_control
\password planora_worker
\password planora_recovery_a
\password planora_recovery_b
\password planora_backup
\echo 'Local-production database initialized. Keep all role passwords in a secure vault.'
