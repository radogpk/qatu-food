ALTER TABLE branches
  ADD COLUMN IF NOT EXISTS schedule jsonb NOT NULL DEFAULT '[
    {"dia":0,"abierta":true,"apertura":"00:00","cierre":"23:59"},
    {"dia":1,"abierta":true,"apertura":"00:00","cierre":"23:59"},
    {"dia":2,"abierta":true,"apertura":"00:00","cierre":"23:59"},
    {"dia":3,"abierta":true,"apertura":"00:00","cierre":"23:59"},
    {"dia":4,"abierta":true,"apertura":"00:00","cierre":"23:59"},
    {"dia":5,"abierta":true,"apertura":"00:00","cierre":"23:59"},
    {"dia":6,"abierta":true,"apertura":"00:00","cierre":"23:59"}
  ]'::jsonb,
  ADD COLUMN IF NOT EXISTS orders_paused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS delivery_paused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pause_reason text NOT NULL DEFAULT '',
  DROP CONSTRAINT IF EXISTS branches_schedule_es_semanal,
  ADD CONSTRAINT branches_schedule_es_semanal CHECK (jsonb_typeof(schedule) = 'array' AND jsonb_array_length(schedule) = 7);
