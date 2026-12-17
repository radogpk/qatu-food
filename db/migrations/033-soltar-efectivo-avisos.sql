-- 030 · Decisiones de reparto tomadas siguiendo la práctica de las grandes apps de delivery.
-- 1) El repartidor suelta un viaje aceptado solo antes de recoger; después, solo el despachador reasigna con incidencia.
-- 2) Saldo de efectivo por repartidor, límite por operador y horario nocturno sin efectivo.
-- 3) Avisos push con proveedor intercambiable (simulado, Web Push estándar, FCM preparado) y bandeja de salida.

-- ── 1 · Soltar y reasignar ───────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE delivery_carriers ADD COLUMN release_alert_threshold smallint NOT NULL DEFAULT 3 CHECK (release_alert_threshold BETWEEN 1 AND 20);

ALTER TABLE delivery_trips ADD COLUMN released_at timestamptz;
ALTER TABLE parcels ADD COLUMN released_at timestamptz;
-- Quién cobra la ganancia de un viaje reasignado tras el recojo (lo decide el despachador). NULL: quien entrega.
ALTER TABLE delivery_trips ADD COLUMN paid_rider_id text REFERENCES delivery_riders(id);
ALTER TABLE parcels ADD COLUMN paid_rider_id text REFERENCES delivery_riders(id);

CREATE TABLE delivery_rider_releases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  carrier_id text NOT NULL REFERENCES delivery_carriers(id),
  rider_id text NOT NULL REFERENCES delivery_riders(id),
  order_id uuid REFERENCES delivery_trips(order_id),
  parcel_id uuid REFERENCES parcels(id),
  -- soltado: el repartidor lo dejó antes de recoger. reasignado: el despachador lo pasó a otro después del recojo.
  kind text NOT NULL CHECK (kind IN ('soltado', 'reasignado')),
  reason text NOT NULL CHECK (reason IN ('moto_averiada', 'accidente', 'demora_local', 'otro')),
  note text CHECK (note IS NULL OR length(note) <= 300),
  new_rider_id text REFERENCES delivery_riders(id),
  paid_to text CHECK (paid_to IS NULL OR paid_to IN ('anterior', 'nuevo')),
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((order_id IS NULL) <> (parcel_id IS NULL)),
  CHECK (reason <> 'otro' OR note IS NOT NULL),
  CHECK ((kind = 'reasignado') = (paid_to IS NOT NULL))
);
CREATE INDEX delivery_rider_releases_dia ON delivery_rider_releases(rider_id, created_at DESC);

-- ── 2 · Efectivo ────────────────────────────────────────────────────────────────────────────────────────────────
-- Límite de efectivo en mano (NULL: sin límite) y horario nocturno sin efectivo (ambos NULL: desactivado).
ALTER TABLE delivery_carriers ADD COLUMN cash_limit_cents integer DEFAULT 30000 CHECK (cash_limit_cents IS NULL OR cash_limit_cents BETWEEN 0 AND 1000000);
ALTER TABLE delivery_carriers ADD COLUMN cash_night_from time;
ALTER TABLE delivery_carriers ADD COLUMN cash_night_to time;
ALTER TABLE delivery_carriers ADD CONSTRAINT delivery_carriers_noche_completa CHECK ((cash_night_from IS NULL) = (cash_night_to IS NULL));

-- La rendición guarda también el efectivo cobrado: lo esperado pasa a ser efectivo menos la ganancia que el repartidor retiene.
ALTER TABLE delivery_rider_closings ADD COLUMN cash_cents integer CHECK (cash_cents IS NULL OR cash_cents >= 0);

/** ¿Está el operador en su horario sin efectivo? (hora de Lima; el horario puede cruzar la medianoche). */
CREATE FUNCTION carrier_sin_efectivo_ahora(p_carrier text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT CASE
      WHEN c.cash_night_from IS NULL THEN false
      WHEN c.cash_night_from <= c.cash_night_to THEN (now() AT TIME ZONE 'America/Lima')::time >= c.cash_night_from AND (now() AT TIME ZONE 'America/Lima')::time < c.cash_night_to
      ELSE (now() AT TIME ZONE 'America/Lima')::time >= c.cash_night_from OR (now() AT TIME ZONE 'America/Lima')::time < c.cash_night_to END
    FROM delivery_carriers c WHERE c.id = p_carrier), false)
$$;

/**
 * Efectivo en mano de un repartidor: lo cobrado en efectivo en sus entregas, menos la ganancia que retiene (de todas sus
 * entregas, también las pagadas con Yape o Plin), menos lo que ya rindió al despachador. Negativo: el despacho le debe.
 */
CREATE FUNCTION rider_saldo_efectivo(p_rider text) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT (
    coalesce((SELECT sum(o.total_cents + t.fee_cents) FROM delivery_trips t JOIN orders o ON o.id = t.order_id
      WHERE t.rider_id = p_rider AND t.state = 'entregado' AND o.payment_method = 'efectivo'), 0)
  + coalesce((SELECT sum(p.fee_cents) FROM parcels p WHERE p.rider_id = p_rider AND p.state = 'entregado' AND p.payment_method = 'efectivo'), 0)
  - coalesce((SELECT sum(t.carrier_cents) FROM delivery_trips t WHERE coalesce(t.paid_rider_id, t.rider_id) = p_rider AND t.state = 'entregado'), 0)
  - coalesce((SELECT sum(p.carrier_cents) FROM parcels p WHERE coalesce(p.paid_rider_id, p.rider_id) = p_rider AND p.state = 'entregado'), 0)
  - coalesce((SELECT sum(c.received_cents) FROM delivery_rider_closings c WHERE c.rider_id = p_rider), 0)
  )::integer
$$;

-- ── 3 · Avisos push ─────────────────────────────────────────────────────────────────────────────────────────────
-- Una suscripción por navegador o teléfono. Destino: un repartidor, una sede (su personal) o un pedido (su comprador).
CREATE TABLE push_subscriptions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  target_kind text NOT NULL CHECK (target_kind IN ('repartidor', 'sede', 'pedido')),
  target_id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('webpush', 'fcm')),
  endpoint text NOT NULL CHECK (length(endpoint) BETWEEN 20 AND 1000),
  p256dh text CHECK (p256dh IS NULL OR length(p256dh) BETWEEN 80 AND 100),
  auth text CHECK (auth IS NULL OR length(auth) BETWEEN 16 AND 30),
  platform text NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  events text[] NOT NULL CHECK (cardinality(events) BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_ok_at timestamptz,
  failures smallint NOT NULL DEFAULT 0,
  revoked_at timestamptz,
  CHECK (channel <> 'webpush' OR (p256dh IS NOT NULL AND auth IS NOT NULL)),
  UNIQUE (target_kind, target_id, endpoint)
);
CREATE INDEX push_subscriptions_destino ON push_subscriptions(target_kind, target_id) WHERE revoked_at IS NULL;

-- Bandeja de salida: la escribe la base en la misma transacción que el hecho; un despachador la envía después.
-- Solo textos sin datos personales: referencia, importe del viaje, distancia o estado.
CREATE TABLE push_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subscription_id bigint NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('oferta', 'pedido_nuevo', 'estado_pedido', 'viaje_soltado')),
  title text NOT NULL CHECK (length(title) <= 80),
  body text NOT NULL CHECK (length(body) <= 200),
  url text NOT NULL CHECK (url ~ '^/[A-Za-z0-9/_?=&.-]*$'),
  urgent boolean NOT NULL DEFAULT false,
  ttl_seconds integer NOT NULL DEFAULT 3600 CHECK (ttl_seconds BETWEEN 0 AND 86400),
  dedupe text NOT NULL,
  state text NOT NULL DEFAULT 'pendiente' CHECK (state IN ('pendiente', 'enviado', 'simulado', 'retenido', 'fallido', 'vencido')),
  attempts smallint NOT NULL DEFAULT 0,
  detail text,
  provider text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sent_at timestamptz,
  UNIQUE (subscription_id, dedupe)
);
CREATE INDEX push_outbox_pendiente ON push_outbox(id) WHERE state = 'pendiente';

CREATE FUNCTION push_encolar(p_kind text, p_target text, p_event text, p_title text, p_body text, p_url text,
    p_urgent boolean, p_ttl integer, p_dedupe text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO push_outbox(subscription_id, event, title, body, url, urgent, ttl_seconds, dedupe)
  SELECT s.id, p_event, p_title, p_body, p_url, p_urgent, p_ttl, p_dedupe FROM push_subscriptions s
   WHERE s.target_kind = p_kind AND s.target_id = p_target AND s.revoked_at IS NULL AND p_event = ANY(s.events)
  ON CONFLICT (subscription_id, dedupe) DO NOTHING
$$;

-- Oferta nueva → al repartidor, urgente, con la vida de la oferta. Sin datos del comprador ni dirección.
CREATE FUNCTION delivery_offers_push() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  importe integer; distancia integer; segundos integer;
BEGIN
  segundos := greatest(1, ceil(extract(epoch FROM NEW.expires_at - clock_timestamp())))::integer;
  IF NEW.order_id IS NOT NULL THEN
    SELECT t.carrier_cents, t.distance_m INTO importe, distancia FROM delivery_trips t WHERE t.order_id = NEW.order_id;
  ELSE
    SELECT p.carrier_cents, p.distance_m INTO importe, distancia FROM parcels p WHERE p.id = NEW.parcel_id;
  END IF;
  PERFORM push_encolar('repartidor', NEW.rider_id, 'oferta',
    CASE WHEN NEW.order_id IS NOT NULL THEN 'Nuevo viaje' ELSE 'Nuevo envío' END,
    'Ganas S/ ' || to_char(coalesce(importe, 0) / 100.0, 'FM9990.00')
      || CASE WHEN distancia IS NOT NULL THEN ' · ' || to_char(distancia / 1000.0, 'FM990.0') || ' km' ELSE '' END
      || ' · Responde en ' || segundos || ' s',
    '/aliado', true, segundos, 'oferta:' || NEW.id);
  RETURN NULL;
END $$;
CREATE TRIGGER delivery_offers_push AFTER INSERT ON delivery_offers FOR EACH ROW EXECUTE FUNCTION delivery_offers_push();

-- Pedido nuevo → al personal de la sede que lo pidió.
CREATE FUNCTION orders_push_sede() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM push_encolar('sede', NEW.branch_id, 'pedido_nuevo', 'Pedido nuevo ' || NEW.reference,
    CASE WHEN EXISTS (SELECT 1 FROM delivery_trips t WHERE t.order_id = NEW.id) THEN 'Delivery' ELSE 'Para recoger' END
      || ' · S/ ' || to_char(NEW.total_cents / 100.0, 'FM99990.00') || '. Ábrelo para confirmarlo.',
    '/gestion', true, 900, 'pedido:' || NEW.id);
  RETURN NULL;
END $$;
-- AFTER INSERT con la constraint diferida al final de la transacción: el viaje de delivery ya existe al encolar.
CREATE CONSTRAINT TRIGGER orders_push_sede AFTER INSERT ON orders DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION orders_push_sede();

-- Cambio de estado → al comprador del pedido (además de la bandeja simulada de 024, que se conserva).
CREATE FUNCTION orders_push_comprador() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  texto text;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    texto := CASE NEW.status
      WHEN 'confirmado' THEN 'El local confirmó tu pedido.'
      WHEN 'en preparación' THEN 'Tu pedido se está preparando.'
      WHEN 'listo' THEN 'Tu pedido está listo.'
      WHEN 'recogido' THEN 'Tu pedido va en camino o ya lo recogiste.'
      WHEN 'entregado' THEN 'Pedido entregado. ¡Buen provecho!'
      WHEN 'rechazado' THEN 'El local no pudo aceptar tu pedido.'
      WHEN 'cancelado' THEN 'Tu pedido fue cancelado.'
    END;
    IF texto IS NOT NULL THEN
      PERFORM push_encolar('pedido', NEW.id::text, 'estado_pedido', 'Pedido ' || NEW.reference, texto,
        '/seguimiento', false, 3600, 'estado:' || NEW.id || ':' || NEW.status);
    END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER orders_push_comprador AFTER UPDATE OF status ON orders FOR EACH ROW EXECUTE FUNCTION orders_push_comprador();
