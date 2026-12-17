ALTER TABLE carts ADD COLUMN delivery_quote jsonb;
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders ADD CHECK (status IN ('recibido','confirmado','en preparación','listo','recogido','rechazado','cancelado','entregado'));

CREATE TABLE delivery_carriers (
  id text PRIMARY KEY, login text NOT NULL UNIQUE, password_hash text NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE delivery_sessions (
  token_hash text PRIMARY KEY, carrier_id text NOT NULL REFERENCES delivery_carriers, expires_at timestamptz NOT NULL
);
CREATE TABLE delivery_branches (
  branch_id text PRIMARY KEY REFERENCES branches, carrier_id text NOT NULL REFERENCES delivery_carriers
);
CREATE TABLE delivery_rules (
  carrier_id text NOT NULL REFERENCES delivery_carriers, zone text NOT NULL, slot text NOT NULL,
  cutoff time NOT NULL, capacity integer NOT NULL CHECK(capacity >= 0),
  fee_cents integer NOT NULL CHECK(fee_cents >= 0), carrier_cents integer NOT NULL CHECK(carrier_cents BETWEEN 0 AND fee_cents),
  PRIMARY KEY (carrier_id,zone,slot)
);
CREATE TABLE delivery_trips (
  order_id uuid PRIMARY KEY REFERENCES orders, carrier_id text NOT NULL REFERENCES delivery_carriers,
  zone text NOT NULL, slot text NOT NULL, service_date date NOT NULL, destination text NOT NULL,
  state text NOT NULL CHECK(state IN ('solicitado','aceptado','rechazado','retirado','entregado','incidencia','cancelado')),
  fee_cents integer NOT NULL CHECK(fee_cents >= 0), carrier_cents integer NOT NULL CHECK(carrier_cents BETWEEN 0 AND fee_cents),
  created_at timestamptz NOT NULL DEFAULT now(), picked_up_at timestamptz, delivered_at timestamptz,
  CHECK ((state = 'entregado') = (delivered_at IS NOT NULL))
);
CREATE INDEX delivery_trips_capacity ON delivery_trips(carrier_id,zone,slot,service_date);
CREATE TABLE delivery_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, order_id uuid NOT NULL REFERENCES delivery_trips,
  state text NOT NULL, actor text NOT NULL, reason text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE delivery_attempts (
  carrier_id text NOT NULL REFERENCES delivery_carriers, attempt text NOT NULL, reference text NOT NULL,
  state text NOT NULL, reason text NOT NULL, PRIMARY KEY(carrier_id,attempt)
);
CREATE VIEW entregas_para_liquidar AS
 SELECT o.reference AS referencia, o.branch_id AS sede, o.origin AS origen, t.delivered_at AS entregado_en,
 o.total_cents::bigint AS productos_centimos, t.fee_cents::bigint AS envio_centimos,
 t.carrier_cents::bigint AS operador_centimos, (o.total_cents::bigint*o.rate_bps+5000)/10000 AS comision_centimos
 FROM orders o JOIN delivery_trips t ON t.order_id=o.id WHERE t.state='entregado';
