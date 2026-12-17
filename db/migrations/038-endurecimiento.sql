-- 038 · Endurecimiento para producción: lotes de saldo, límites compartidos, cola de trabajos, errores, respaldos e índices

-- A1/A2 · Imputación por lotes FIFO y deuda promocional
CREATE TABLE wallet_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usage_movement_id uuid NOT NULL REFERENCES wallet_movements(id) ON DELETE CASCADE,
  lot_movement_id uuid NOT NULL REFERENCES wallet_movements(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  reversed_cents integer NOT NULL DEFAULT 0 CHECK (reversed_cents >= 0 AND reversed_cents <= amount_cents),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX wallet_allocations_usage_idx ON wallet_allocations (usage_movement_id);
CREATE INDEX wallet_allocations_lot_idx ON wallet_allocations (lot_movement_id);

CREATE TABLE wallet_promo_debts (
  buyer_phone text PRIMARY KEY,
  debt_cents integer NOT NULL DEFAULT 0 CHECK (debt_cents >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Backfill de usos promocionales existentes a lotes vigentes en orden FIFO
DO $$
DECLARE
  u RECORD;
  l RECORD;
  pendiente integer;
  tomar integer;
BEGIN
  FOR u IN
    SELECT id, buyer_phone, abs(amount_cents) AS monto, created_at
      FROM wallet_movements
     WHERE wallet_type = 'promo' AND kind = 'uso_pedido' AND amount_cents < 0
       AND NOT EXISTS (SELECT 1 FROM wallet_allocations a WHERE a.usage_movement_id = wallet_movements.id)
     ORDER BY created_at ASC
  LOOP
    pendiente := u.monto;
    FOR l IN
      SELECT m.id,
             m.amount_cents - coalesce((SELECT sum(a.amount_cents - a.reversed_cents) FROM wallet_allocations a WHERE a.lot_movement_id = m.id), 0) AS disp
        FROM wallet_movements m
       WHERE m.buyer_phone = u.buyer_phone
         AND m.wallet_type = 'promo'
         AND m.amount_cents > 0
         AND (m.expires_at IS NULL OR m.expires_at > u.created_at)
       ORDER BY m.expires_at ASC NULLS LAST, m.created_at ASC
    LOOP
      EXIT WHEN pendiente <= 0;
      IF l.disp > 0 THEN
        tomar := LEAST(pendiente, l.disp);
        INSERT INTO wallet_allocations(usage_movement_id, lot_movement_id, amount_cents, created_at)
        VALUES (u.id, l.id, tomar, u.created_at);
        pendiente := pendiente - tomar;
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- B1 · Límites compartidos entre instancias
CREATE UNLOGGED TABLE rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL DEFAULT 1,
  expires_at timestamptz NOT NULL
);

CREATE INDEX rate_limits_exp_idx ON rate_limits (expires_at);

-- B2 · Cola de trabajos persistente con reintentos
CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key text UNIQUE,
  status text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','en_proceso','completado','fallido')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  run_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX jobs_ready_idx ON jobs (status, run_at) WHERE status = 'pendiente';

-- B3 · Errores de cliente y registro de respaldos programados
CREATE TABLE client_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('web','flutter')),
  route text NOT NULL DEFAULT '',
  message text NOT NULL,
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX client_errors_created_idx ON client_errors (created_at DESC);

CREATE TABLE backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('diario','semanal_restauracion')),
  status text NOT NULL CHECK (status IN ('ok','error')),
  file_path text NOT NULL DEFAULT '',
  sha256 text NOT NULL DEFAULT '',
  size_bytes bigint NOT NULL DEFAULT 0,
  duration_ms integer NOT NULL DEFAULT 0,
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX backup_runs_kind_idx ON backup_runs (kind, created_at DESC);

-- B6 · Columna normalizada e índices para consultas frecuentes (incluye referidos sin regexp_replace LIKE)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_phone_norm text;

UPDATE orders
   SET buyer_phone_norm = right(regexp_replace(buyer_contact, '\D', '', 'g'), 9)
 WHERE buyer_phone_norm IS NULL;

CREATE OR REPLACE FUNCTION orders_set_phone_norm() RETURNS trigger AS $$
BEGIN
  NEW.buyer_phone_norm := right(regexp_replace(coalesce(NEW.buyer_contact, ''), '\D', '', 'g'), 9);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS orders_phone_norm_trg ON orders;
CREATE TRIGGER orders_phone_norm_trg
  BEFORE INSERT OR UPDATE OF buyer_contact ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_set_phone_norm();

CREATE INDEX IF NOT EXISTS orders_buyer_phone_norm_idx ON orders (buyer_phone_norm, status);
CREATE INDEX IF NOT EXISTS orders_branch_status_created_idx ON orders (branch_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_scheduled_release_idx ON orders (status, release_at) WHERE status = 'programado';
CREATE INDEX IF NOT EXISTS delivery_trips_state_created_idx ON delivery_trips (state, created_at DESC);
