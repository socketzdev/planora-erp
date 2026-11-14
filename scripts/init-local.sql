-- Apenas para uma instância PostgreSQL nova e isolada, nunca produção.
CREATE ROLE planora_migration LOGIN PASSWORD 'local_migration_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_runtime LOGIN PASSWORD 'local_runtime_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_identity LOGIN PASSWORD 'local_identity_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_control LOGIN PASSWORD 'local_control_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_worker LOGIN PASSWORD 'local_worker_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
-- Credenciais de recuperação offline: nunca expor à API HTTP ou ao worker.
CREATE ROLE planora_recovery_a LOGIN PASSWORD 'local_recovery_a_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE planora_recovery_b LOGIN PASSWORD 'local_recovery_b_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
ALTER ROLE planora_recovery_a SET statement_timeout = '5s';
ALTER ROLE planora_recovery_b SET statement_timeout = '5s';
ALTER ROLE planora_control SET statement_timeout = '5s';
ALTER ROLE planora_control SET idle_in_transaction_session_timeout = '5s';
ALTER ROLE planora_worker SET statement_timeout = '5s';
ALTER ROLE planora_worker SET idle_in_transaction_session_timeout = '5s';
CREATE DATABASE planora_dev OWNER planora_migration;
CREATE DATABASE planora_test OWNER planora_migration;
\connect planora_dev
GRANT USAGE ON SCHEMA public TO planora_runtime;
GRANT USAGE ON SCHEMA public TO planora_identity;
GRANT USAGE ON SCHEMA public TO planora_control;
GRANT USAGE ON SCHEMA public TO planora_worker;
GRANT USAGE ON SCHEMA public TO planora_recovery_a;
GRANT USAGE ON SCHEMA public TO planora_recovery_b;
\connect planora_test
GRANT USAGE ON SCHEMA public TO planora_runtime;
GRANT USAGE ON SCHEMA public TO planora_identity;
GRANT USAGE ON SCHEMA public TO planora_control;
GRANT USAGE ON SCHEMA public TO planora_worker;
GRANT USAGE ON SCHEMA public TO planora_recovery_a;
GRANT USAGE ON SCHEMA public TO planora_recovery_b;
