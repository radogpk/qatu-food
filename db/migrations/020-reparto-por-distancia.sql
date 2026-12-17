-- 016 · Ubicación de entrega, zonas como polígonos y envío por distancia con recargos.
-- Sin mapas externos: el croquis se dibuja en el navegador con las coordenadas guardadas aquí.

-- Ubicación de la sede (grados decimales, WGS 84).
ALTER TABLE branches ADD COLUMN lat numeric(9,6) CHECK (lat BETWEEN -90 AND 90);
ALTER TABLE branches ADD COLUMN lng numeric(9,6) CHECK (lng BETWEEN -180 AND 180);
ALTER TABLE branches ADD CONSTRAINT branches_ubicacion_completa CHECK ((lat IS NULL) = (lng IS NULL));

-- Polígono de cada zona del aliado: lista de vértices [lat, lng], al menos 3.
CREATE TABLE delivery_zones (
  carrier_id text NOT NULL REFERENCES delivery_carriers,
  zone text NOT NULL CHECK (length(zone) BETWEEN 2 AND 80),
  polygon jsonb NOT NULL CHECK (jsonb_typeof(polygon) = 'array' AND jsonb_array_length(polygon) BETWEEN 3 AND 200),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (carrier_id, zone)
);

-- Tarifa por distancia del aliado. Si está activa, el comprador debe indicar la ubicación de entrega.
-- envío = tarifa de la franja + km adicionales sobre los incluidos × precio por km + recargos activos.
-- El aliado recibe su parte de la franja más la proporción `extra_share_bps` de lo adicional.
CREATE TABLE delivery_pricing (
  carrier_id text PRIMARY KEY REFERENCES delivery_carriers,
  active boolean NOT NULL DEFAULT false,
  included_m integer NOT NULL CHECK (included_m BETWEEN 0 AND 50000),
  per_km_cents integer NOT NULL CHECK (per_km_cents BETWEEN 0 AND 10000),
  max_m integer NOT NULL CHECK (max_m BETWEEN 500 AND 50000),
  extra_share_bps integer NOT NULL DEFAULT 10000 CHECK (extra_share_bps BETWEEN 0 AND 10000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (included_m <= max_m)
);

-- Recargos: lluvia, noche, feriado... Con `slot` nulo se aplica a toda franja mientras esté activo.
CREATE TABLE delivery_surcharges (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  carrier_id text NOT NULL REFERENCES delivery_carriers,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 40),
  cents integer NOT NULL CHECK (cents BETWEEN 1 AND 5000),
  slot text,
  active boolean NOT NULL DEFAULT false,
  UNIQUE (carrier_id, name)
);

-- Destino geográfico del viaje (para el reparto y el seguimiento de 017).
ALTER TABLE delivery_trips ADD COLUMN dest_lat numeric(9,6);
ALTER TABLE delivery_trips ADD COLUMN dest_lng numeric(9,6);
ALTER TABLE delivery_trips ADD COLUMN distance_m integer CHECK (distance_m IS NULL OR distance_m >= 0);
ALTER TABLE delivery_trips ADD COLUMN fee_detail jsonb;
ALTER TABLE delivery_trips ADD CONSTRAINT delivery_trips_destino_completo CHECK ((dest_lat IS NULL) = (dest_lng IS NULL));

-- La auditoría de administración registra también los cambios de reparto.
ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_entidad_check;
ALTER TABLE admin_audit ADD CONSTRAINT admin_audit_entidad_check
  CHECK (entidad IN ('comercio','sede','personal','administrador','aliado','zona','recargo'));
