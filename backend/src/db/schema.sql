CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name VARCHAR(120) NOT NULL,
  last_name VARCHAR(120) NOT NULL,
  full_name VARCHAR(240) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  mobile_number VARCHAR(30) NOT NULL,
  whatsapp_number VARCHAR(30) NOT NULL,
  address_location TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(80) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scanner_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(80) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  counter_name VARCHAR(120) NOT NULL DEFAULT 'Main Food Counter',
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_code VARCHAR(20) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  college_name VARCHAR(255) NOT NULL,
  department VARCHAR(160) NOT NULL,
  year_of_study VARCHAR(40) NOT NULL,
  course VARCHAR(160) NOT NULL,
  roll_number VARCHAR(80) NOT NULL,
  registration_type VARCHAR(40) NOT NULL CHECK (registration_type IN ('Individual', 'Team')),
  team_name VARCHAR(160),
  events TEXT[] NOT NULL DEFAULT '{}',
  other_event_note VARCHAR(255),
  photo_path TEXT,
  source VARCHAR(40) NOT NULL DEFAULT 'WEBSITE',
  external_submission_id VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  rejection_reason TEXT,
  approved_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejected_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  rejected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qr_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL UNIQUE REFERENCES registrations(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  token_ciphertext TEXT NOT NULL,
  token_preview VARCHAR(32) NOT NULL,
  scan_count INTEGER NOT NULL DEFAULT 0 CHECK (scan_count >= 0 AND scan_count <= max_scans),
  max_scans INTEGER NOT NULL DEFAULT 3 CHECK (max_scans > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXHAUSTED', 'REVOKED')),
  last_scanned_at TIMESTAMPTZ,
  exhausted_at TIMESTAMPTZ,
  fest_access_granted BOOLEAN NOT NULL DEFAULT FALSE,
  fest_access_at TIMESTAMPTZ,
  fest_access_by UUID REFERENCES scanner_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_qr_codes_one_active_per_reg
  ON qr_codes (registration_id)
  WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  access_count INTEGER NOT NULL DEFAULT 0,
  last_accessed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scan_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_code_id UUID REFERENCES qr_codes(id) ON DELETE SET NULL,
  registration_id UUID REFERENCES registrations(id) ON DELETE SET NULL,
  registration_code VARCHAR(20),
  student_name VARCHAR(240),
  qr_token_ref VARCHAR(64) NOT NULL,
  scanner_user_id UUID REFERENCES scanner_users(id) ON DELETE SET NULL,
  scanner_username VARCHAR(80),
  device_info TEXT,
  ip_address VARCHAR(64),
  idempotency_key VARCHAR(120),
  scan_result VARCHAR(20) NOT NULL CHECK (scan_result IN ('SUCCESS', 'INVALID', 'LIMIT_REACHED')),
  reason TEXT,
  scan_number INTEGER,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_scan_logs_idempotency_success
  ON scan_logs (qr_code_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND scan_result = 'SUCCESS';

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  admin_email VARCHAR(255),
  action VARCHAR(80) NOT NULL,
  target_type VARCHAR(60) NOT NULL,
  target_id VARCHAR(120),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID REFERENCES registrations(id) ON DELETE CASCADE,
  recipient_email VARCHAR(255) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  provider VARCHAR(40) NOT NULL,
  delivery_status VARCHAR(30) NOT NULL,
  verification_url_preview TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_registrations_status ON registrations (status);
CREATE INDEX IF NOT EXISTS idx_registrations_created_at ON registrations (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_registrations_code ON registrations (registration_code);
CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_mobile ON users (mobile_number);
CREATE INDEX IF NOT EXISTS idx_qr_codes_token_hash ON qr_codes (token_hash);
CREATE INDEX IF NOT EXISTS idx_email_tokens_hash ON email_verification_tokens (token_hash);
CREATE INDEX IF NOT EXISTS idx_scan_logs_scanned_at ON scan_logs (scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_logs_reg_code ON scan_logs (registration_code);
CREATE INDEX IF NOT EXISTS idx_scan_logs_result ON scan_logs (scan_result);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON admin_audit_logs (created_at DESC);

ALTER TABLE registrations ADD COLUMN IF NOT EXISTS source VARCHAR(40) NOT NULL DEFAULT 'WEBSITE';
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS external_submission_id VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS uq_registrations_external_id
  ON registrations (external_submission_id)
  WHERE external_submission_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS integration_settings (
  key VARCHAR(80) PRIMARY KEY,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_type VARCHAR(30) NOT NULL,
  sheet_id VARCHAR(120),
  rows_total INTEGER NOT NULL DEFAULT 0,
  rows_imported INTEGER NOT NULL DEFAULT 0,
  rows_skipped INTEGER NOT NULL DEFAULT 0,
  rows_failed INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  triggered_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sync_runs_created_at ON sync_runs (created_at DESC);

ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS fest_access_granted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS fest_access_at TIMESTAMPTZ;
ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS fest_access_by UUID REFERENCES scanner_users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS fest_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_code_id UUID REFERENCES qr_codes(id) ON DELETE SET NULL,
  registration_id UUID REFERENCES registrations(id) ON DELETE SET NULL,
  registration_code VARCHAR(20),
  student_name VARCHAR(240),
  college_name VARCHAR(255),
  course VARCHAR(160),
  qr_token_ref VARCHAR(64) NOT NULL,
  scanner_user_id UUID REFERENCES scanner_users(id) ON DELETE SET NULL,
  scanner_username VARCHAR(80),
  device_info TEXT,
  ip_address VARCHAR(64),
  access_result VARCHAR(30) NOT NULL CHECK (access_result IN ('ACCESS_GRANTED', 'ALREADY_ACCESSED', 'INVALID')),
  reason TEXT,
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fest_access_logs_accessed_at ON fest_access_logs (accessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_fest_access_logs_reg_code ON fest_access_logs (registration_code);
CREATE INDEX IF NOT EXISTS idx_fest_access_logs_result ON fest_access_logs (access_result);

CREATE TABLE IF NOT EXISTS suppressed_sheet_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_submission_id VARCHAR(255) UNIQUE,
  email VARCHAR(255) NOT NULL,
  source VARCHAR(40),
  suppressed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_suppressed_sheet_email
  ON suppressed_sheet_submissions (email);
