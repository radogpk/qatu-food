-- 033 · Tiempos de preparación, pedidos programados y saturación del local.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS prep_minutes integer CHECK (prep_minutes IS NULL OR prep_minutes BETWEEN 5 AND 120);

ALTER TABLE branches
  ADD COLUMN IF NOT EXISTS capacity_active integer NOT NULL DEFAULT 8 CHECK (capacity_active BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS slot_capacity integer NOT NULL DEFAULT 4 CHECK (slot_capacity BETWEEN 1 AND 50),
  ADD COLUMN IF NOT EXISTS busy_extra_minutes integer NOT NULL DEFAULT 0 CHECK (busy_extra_minutes IN (0, 10, 20, 30)),
  ADD COLUMN IF NOT EXISTS busy_until timestamptz,
  ADD COLUMN IF NOT EXISTS auto_busy_extra_minutes integer NOT NULL DEFAULT 0 CHECK (auto_busy_extra_minutes IN (0, 10)),
  ADD COLUMN IF NOT EXISTS paused_until timestamptz,
  ADD COLUMN IF NOT EXISTS pause_kind text CHECK (pause_kind IS NULL OR pause_kind IN ('manual', 'saturacion', 'sin_respuesta')),
  ADD COLUMN IF NOT EXISTS consecutive_expired integer NOT NULL DEFAULT 0 CHECK (consecutive_expired >= 0);

ALTER TABLE carts
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;

ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE orders
  ADD CONSTRAINT orders_status_check CHECK (status IN ('programado','recibido','confirmado','en preparación','listo','recogido','rechazado','cancelado','entregado'));

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz,
  ADD COLUMN IF NOT EXISTS release_at timestamptz,
  ADD COLUMN IF NOT EXISTS extra_prep_minutes integer NOT NULL DEFAULT 0 CHECK (extra_prep_minutes BETWEEN 0 AND 45),
  ADD COLUMN IF NOT EXISTS eta_min_at timestamptz,
  ADD COLUMN IF NOT EXISTS eta_max_at timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS ready_at timestamptz,
  ADD COLUMN IF NOT EXISTS delay_alerted_at timestamptz;

CREATE INDEX IF NOT EXISTS orders_programados_release_idx
  ON orders (release_at) WHERE status = 'programado' AND release_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS orders_slot_count_idx
  ON orders (branch_id, scheduled_for) WHERE scheduled_for IS NOT NULL AND status NOT IN ('cancelado', 'rechazado');

CREATE TABLE IF NOT EXISTS branch_special_dates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id text NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  special_date date NOT NULL,
  closed boolean NOT NULL DEFAULT false,
  open_time time,
  close_time time,
  label text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, special_date)
);

CREATE TABLE IF NOT EXISTS branch_status_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id text NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN (
    'ocupado_manual','ocupado_fin','saturacion_extra','saturacion_fin',
    'pausa_manual','pausa_saturacion','pausa_sin_respuesta','reanudado','alerta_retraso'
  )),
  extra_minutes integer NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT '',
  actor text NOT NULL DEFAULT 'sistema',
  until_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS branch_status_events_idx
  ON branch_status_events (branch_id, created_at DESC);
