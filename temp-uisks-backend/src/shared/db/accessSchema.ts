import { Pool } from "pg";

// Registration & access levels (ВНТИ access spec). Idempotent: runs on every start, so the
// same code upgrades a fresh database, a developer copy and production without manual SQL.
const STATEMENTS = [
  `CREATE EXTENSION IF NOT EXISTS pgcrypto`,
  // Base users table (same as docker/users-db/init/001_init_users.sql): databases that were
  // not created from the docker init scripts (e.g. production) may not have it yet.
  `CREATE TABLE IF NOT EXISTS users (
     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
     email TEXT UNIQUE NOT NULL,
     full_name TEXT NOT NULL,
     password_hash TEXT NOT NULL,
     role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'staff', 'viewer')),
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
  `CREATE INDEX IF NOT EXISTS idx_users_email ON users (email)`,
  // Organizations are identified by BIN; several representatives can belong to one.
  `CREATE TABLE IF NOT EXISTS organizations (
     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
     bin TEXT NOT NULL UNIQUE CHECK (bin ~ '^[0-9]{12}$'),
     name TEXT NOT NULL,
     region TEXT NULL,
     city TEXT NULL,
     street TEXT NULL,
     house TEXT NULL,
     postal_code TEXT NULL,
     phone TEXT NULL,
     email TEXT NULL,
     source TEXT NOT NULL DEFAULT 'manual',
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS account_type TEXT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id UUID NULL REFERENCES organizations(id)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS position TEXT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified'`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_method TEXT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS ecp_signature TEXT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS ecp_signed_data TEXT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS ecp_signed_at TIMESTAMPTZ NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS bulk_export_allowed BOOLEAN NOT NULL DEFAULT FALSE`,
  `DO $$ BEGIN
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_account_type_check') THEN
       ALTER TABLE users ADD CONSTRAINT users_account_type_check
         CHECK (account_type IS NULL OR account_type IN ('INDIVIDUAL', 'LEGAL_ENTITY'));
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_verification_status_check') THEN
       ALTER TABLE users ADD CONSTRAINT users_verification_status_check
         CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected'));
     END IF;
   END $$`,
  // Downloads and exports journal (spec §9): who, which organization, when, what, format, how many.
  `CREATE TABLE IF NOT EXISTS access_audit_log (
     id BIGSERIAL PRIMARY KEY,
     user_id UUID NULL,
     email TEXT NULL,
     account_type TEXT NULL,
     organization_bin TEXT NULL,
     action TEXT NOT NULL,
     dataset TEXT NOT NULL,
     format TEXT NULL,
     records INTEGER NULL,
     ip TEXT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
  `CREATE INDEX IF NOT EXISTS idx_access_audit_log_created ON access_audit_log (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_access_audit_log_user ON access_audit_log (user_id)`
];

export const ensureAccessSchema = async (pool: Pool): Promise<void> => {
  for (const statement of STATEMENTS) {
    await pool.query(statement);
  }
};
