-- 028 · Turno del aliado de reparto: «disponible» o «no disponible» desde su app.
-- Mientras no está en turno, sus sedes no ofrecen delivery y Envíos no le asigna paquetes; los viajes en curso siguen.
ALTER TABLE delivery_carriers ADD COLUMN on_shift boolean NOT NULL DEFAULT true;
ALTER TABLE delivery_carriers ADD COLUMN shift_changed_at timestamptz;
CREATE TABLE delivery_shift_events (
  id bigserial PRIMARY KEY,
  carrier_id text NOT NULL REFERENCES delivery_carriers,
  on_shift boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delivery_shift_events_carrier ON delivery_shift_events(carrier_id, created_at DESC);
