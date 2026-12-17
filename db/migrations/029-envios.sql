-- 027 · Envíos: encargos punto a punto con el aliado de reparto. Precio por distancia con tarifas PROVISIONALES
-- configurables desde /admin. El remitente paga al aliado al recoger (efectivo, Yape o Plin); al liquidar, el aliado
-- conserva su parte y la diferencia entra a la caja de la plataforma como 'envio_paqueteria'.
CREATE TABLE parcel_rates (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  carrier_id text REFERENCES delivery_carriers(id),        -- NULL: el primer aliado activo
  active boolean NOT NULL DEFAULT true,
  provisional boolean NOT NULL DEFAULT true,               -- el fundador aún no fija las tarifas definitivas
  base_cents integer NOT NULL CHECK (base_cents BETWEEN 0 AND 100000),
  included_m integer NOT NULL CHECK (included_m BETWEEN 0 AND 50000),
  per_km_cents integer NOT NULL CHECK (per_km_cents BETWEEN 0 AND 10000),
  min_cents integer NOT NULL CHECK (min_cents BETWEEN 0 AND 100000),
  max_m integer NOT NULL CHECK (max_m BETWEEN 500 AND 60000),
  medium_cents integer NOT NULL CHECK (medium_cents BETWEEN 0 AND 100000),
  large_cents integer NOT NULL CHECK (large_cents BETWEEN 0 AND 100000),
  carrier_bps integer NOT NULL CHECK (carrier_bps BETWEEN 0 AND 10000),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Valores de ensayo (provisionales): S/ 6 base con 2 km incluidos, S/ 1,50 por km adicional, mínimo S/ 6, hasta 8 km;
-- mediano +S/ 2, grande +S/ 5; el aliado recibe el 80 %.
INSERT INTO parcel_rates(base_cents, included_m, per_km_cents, min_cents, max_m, medium_cents, large_cents, carrier_bps, updated_by)
VALUES (600, 2000, 150, 600, 8000, 200, 500, 8000, 'migración 029 (provisional)');

CREATE TABLE parcels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE CHECK (reference ~ '^[A-Z]{2,4}-E[A-F0-9]{8,20}$'),
  tracking_hash text NOT NULL UNIQUE,
  attempt text NOT NULL UNIQUE CHECK (length(attempt) BETWEEN 8 AND 128),
  carrier_id text NOT NULL REFERENCES delivery_carriers(id),
  state text NOT NULL DEFAULT 'solicitado'
    CHECK (state IN ('solicitado', 'aceptado', 'recogido', 'entregado', 'rechazado', 'cancelado', 'incidencia')),
  sender_name text NOT NULL CHECK (length(sender_name) BETWEEN 2 AND 80),
  sender_contact text NOT NULL CHECK (length(sender_contact) BETWEEN 6 AND 40),
  origin_address text NOT NULL CHECK (length(origin_address) BETWEEN 4 AND 240),
  origin_lat numeric(9,6) NOT NULL, origin_lng numeric(9,6) NOT NULL,
  recipient_name text NOT NULL CHECK (length(recipient_name) BETWEEN 2 AND 80),
  recipient_contact text NOT NULL CHECK (length(recipient_contact) BETWEEN 6 AND 40),
  dest_address text NOT NULL CHECK (length(dest_address) BETWEEN 4 AND 240),
  dest_lat numeric(9,6) NOT NULL, dest_lng numeric(9,6) NOT NULL,
  description text NOT NULL CHECK (length(description) BETWEEN 3 AND 160),
  size text NOT NULL CHECK (size IN ('pequeno', 'mediano', 'grande')),
  distance_m integer NOT NULL CHECK (distance_m >= 0),
  fee_cents integer NOT NULL CHECK (fee_cents > 0),
  carrier_cents integer NOT NULL,
  fee_detail jsonb NOT NULL,
  provisional boolean NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('efectivo', 'yape', 'plin')),
  cash_tendered_cents integer CHECK (cash_tendered_cents IS NULL OR cash_tendered_cents >= fee_cents),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz, picked_up_at timestamptz, delivered_at timestamptz, closed_at timestamptz,
  settled_at timestamptz, settled_by text,
  CHECK (carrier_cents BETWEEN 0 AND fee_cents),
  CHECK ((state = 'entregado') = (delivered_at IS NOT NULL)),
  CHECK (settled_at IS NULL OR state = 'entregado'),
  CHECK (payment_method = 'efectivo' OR cash_tendered_cents IS NULL)
);
CREATE INDEX parcels_aliado ON parcels(carrier_id, created_at DESC);
CREATE INDEX parcels_por_liquidar ON parcels(carrier_id) WHERE state = 'entregado' AND settled_at IS NULL;

CREATE TABLE parcel_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parcel_id uuid NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  state text NOT NULL, actor text NOT NULL, reason text, attempt text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (actor, attempt)
);

-- Posición del aliado mientras lleva el envío (misma retención que 021).
CREATE TABLE parcel_positions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parcel_id uuid NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  carrier_id text NOT NULL REFERENCES delivery_carriers,
  lat numeric(9,6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng numeric(9,6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m integer CHECK (accuracy_m IS NULL OR accuracy_m BETWEEN 0 AND 5000),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX parcel_positions_ultimo ON parcel_positions(parcel_id, recorded_at DESC);
