-- 036 · Preparación del piloto: zona, lista de espera, alta guiada, documentos cifrados, legales y 2FA

CREATE TABLE pilot_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  active boolean NOT NULL DEFAULT true,
  polygon jsonb NOT NULL DEFAULT '[{"lat":-13.135,"lng":-74.250},{"lat":-13.135,"lng":-74.195},{"lat":-13.190,"lng":-74.195},{"lat":-13.190,"lng":-74.250}]'::jsonb,
  target_merchants integer NOT NULL DEFAULT 20 CHECK (target_merchants BETWEEN 1 AND 500),
  target_drivers integer NOT NULL DEFAULT 15 CHECK (target_drivers BETWEEN 1 AND 500),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO pilot_config(id) VALUES (true) ON CONFLICT (id) DO NOTHING;

CREATE TABLE pilot_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact text NOT NULL,
  address text NOT NULL,
  lat double precision,
  lng double precision,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pilot_waitlist_created_idx ON pilot_waitlist (created_at DESC);

CREATE TABLE merchant_onboarding (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id text REFERENCES merchants(id) ON DELETE SET NULL,
  step integer NOT NULL DEFAULT 1 CHECK (step BETWEEN 1 AND 5),
  business_name text NOT NULL,
  tax_id text NOT NULL,
  payout_phone text NOT NULL,
  bank_account_masked text,
  legal_version text,
  accepted_at timestamptz,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE delivery_riders
  ADD COLUMN docs_status text NOT NULL DEFAULT 'aprobado' CHECK (docs_status IN ('pendiente','aprobado','rechazado')),
  ADD COLUMN docs_review_note text,
  ADD COLUMN docs_reviewed_at timestamptz,
  ADD COLUMN training_completed boolean NOT NULL DEFAULT true,
  ADD COLUMN training_checklist jsonb NOT NULL DEFAULT '{"efectivo":true,"seguridad":true,"trato":true}'::jsonb;

CREATE TABLE driver_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id text NOT NULL REFERENCES delivery_riders(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('dni','licencia','soat','tarjeta_propiedad','foto')),
  mime_type text NOT NULL DEFAULT 'image/webp',
  encrypted_blob bytea NOT NULL,
  iv bytea NOT NULL,
  auth_tag bytea NOT NULL,
  status text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','aprobado','rechazado')),
  review_note text,
  delete_after timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rider_id, doc_type)
);

CREATE INDEX driver_documents_delete_idx ON driver_documents (delete_after) WHERE delete_after IS NOT NULL;

CREATE TABLE legal_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type text NOT NULL CHECK (actor_type IN ('comprador','comercio','repartidor')),
  actor_ref text NOT NULL,
  doc_slug text NOT NULL,
  version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX legal_acceptances_actor_idx ON legal_acceptances (actor_type, actor_ref, doc_slug, accepted_at DESC);

CREATE TABLE admin_totp (
  login text PRIMARY KEY,
  secret_enc text NOT NULL,
  iv text NOT NULL,
  auth_tag text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE admin_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login text NOT NULL,
  code_hash text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX admin_recovery_login_idx ON admin_recovery_codes (login) WHERE used_at IS NULL;
