-- 029 · Repartidores con cuenta propia dentro de cada operador aliado y asignación automática con ofertas.
-- El usuario del aliado (delivery_carriers.login) pasa a ser el DESPACHADOR del operador. Cada repartidor tiene su cuenta,
-- su estado (disponible / no disponible / en viaje), su capacidad y su liquidación de efectivo. Datos personales mínimos
-- (Ley 29733): la baja borra acceso, celular y documento y conserva solo el nombre para el historial de liquidaciones.
CREATE TABLE delivery_riders (
  id text PRIMARY KEY,
  carrier_id text NOT NULL REFERENCES delivery_carriers(id),
  login text UNIQUE CHECK (login IS NULL OR login ~ '^[a-z0-9][a-z0-9._-]{2,39}$'),
  password_hash text,
  must_change_password boolean NOT NULL DEFAULT true,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  phone text CHECK (phone IS NULL OR phone ~ '^9[0-9]{8}$'),
  vehicle text NOT NULL CHECK (vehicle IN ('moto', 'bicicleta', 'auto', 'a pie')),
  plate text CHECK (plate IS NULL OR plate ~ '^[A-Z0-9-]{4,10}$'),
  doc_type text CHECK (doc_type IS NULL OR doc_type IN ('DNI', 'CE')),
  doc_number text CHECK (doc_number IS NULL OR doc_number ~ '^[A-Z0-9]{8,12}$'),
  status text NOT NULL DEFAULT 'activo' CHECK (status IN ('activo', 'suspendido', 'baja')),
  capacity smallint NOT NULL DEFAULT 1 CHECK (capacity BETWEEN 1 AND 3),
  zone text,
  on_shift boolean NOT NULL DEFAULT false,
  available_since timestamptz,
  last_lat numeric(9,6), last_lng numeric(9,6), last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  CHECK ((last_lat IS NULL) = (last_lng IS NULL)),
  CHECK ((doc_type IS NULL) = (doc_number IS NULL)),
  CHECK (status <> 'baja' OR (login IS NULL AND password_hash IS NULL AND phone IS NULL AND doc_number IS NULL AND NOT on_shift AND removed_at IS NOT NULL)),
  CHECK (status = 'baja' OR (login IS NOT NULL AND password_hash IS NOT NULL)),
  CHECK (status = 'activo' OR NOT on_shift)
);
CREATE INDEX delivery_riders_operador ON delivery_riders(carrier_id, status);

CREATE TABLE delivery_rider_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rider_id text NOT NULL REFERENCES delivery_riders(id),
  action text NOT NULL, actor text NOT NULL, detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Una sesión es del despachador (rider_id NULL) o de un repartidor.
ALTER TABLE delivery_sessions ADD COLUMN rider_id text REFERENCES delivery_riders(id) ON DELETE CASCADE;

-- Plazo para responder una oferta, por operador.
ALTER TABLE delivery_carriers ADD COLUMN offer_seconds smallint NOT NULL DEFAULT 60 CHECK (offer_seconds BETWEEN 15 AND 300);

ALTER TABLE delivery_trips ADD COLUMN rider_id text REFERENCES delivery_riders(id);
ALTER TABLE delivery_trips ADD COLUMN unassigned_since timestamptz;
ALTER TABLE parcels ADD COLUMN rider_id text REFERENCES delivery_riders(id);
ALTER TABLE parcels ADD COLUMN unassigned_since timestamptz;
CREATE INDEX delivery_trips_repartidor ON delivery_trips(rider_id, state) WHERE rider_id IS NOT NULL;
CREATE INDEX parcels_repartidor ON parcels(rider_id, state) WHERE rider_id IS NOT NULL;

-- Ofertas: un viaje o envío se ofrece a un repartidor a la vez y un repartidor tiene a lo sumo una oferta pendiente.
-- Los índices únicos parciales son la garantía ante concurrencia: dos repartidores nunca reciben el mismo viaje a la vez.
CREATE TABLE delivery_offers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  carrier_id text NOT NULL REFERENCES delivery_carriers(id),
  rider_id text NOT NULL REFERENCES delivery_riders(id),
  order_id uuid REFERENCES delivery_trips(order_id),
  parcel_id uuid REFERENCES parcels(id),
  state text NOT NULL DEFAULT 'pendiente' CHECK (state IN ('pendiente', 'aceptada', 'rechazada', 'vencida', 'retirada')),
  offered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  responded_at timestamptz,
  reason text CHECK (reason IS NULL OR length(reason) <= 300),
  CHECK ((order_id IS NULL) <> (parcel_id IS NULL)),
  CHECK ((state = 'pendiente') = (responded_at IS NULL)),
  CHECK (expires_at > offered_at)
);
CREATE UNIQUE INDEX delivery_offers_viaje_pendiente ON delivery_offers(order_id) WHERE state = 'pendiente' AND order_id IS NOT NULL;
CREATE UNIQUE INDEX delivery_offers_envio_pendiente ON delivery_offers(parcel_id) WHERE state = 'pendiente' AND parcel_id IS NOT NULL;
CREATE UNIQUE INDEX delivery_offers_repartidor_pendiente ON delivery_offers(rider_id) WHERE state = 'pendiente';
CREATE INDEX delivery_offers_vencimiento ON delivery_offers(expires_at) WHERE state = 'pendiente';

-- Rendición diaria del efectivo de cada repartidor al despachador (hora de Lima).
CREATE TABLE delivery_rider_closings (
  rider_id text NOT NULL REFERENCES delivery_riders(id),
  service_date date NOT NULL,
  trips integer NOT NULL CHECK (trips >= 0),
  parcels integer NOT NULL CHECK (parcels >= 0),
  earnings_cents integer NOT NULL CHECK (earnings_cents >= 0),
  expected_cents integer NOT NULL CHECK (expected_cents >= 0),
  received_cents integer NOT NULL CHECK (received_cents >= 0),
  note text CHECK (note IS NULL OR length(note) <= 300),
  closed_by text NOT NULL,
  closed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rider_id, service_date)
);
