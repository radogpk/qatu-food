-- 014 · Confirmación de pagos con Yape o Plin.
-- El comprador paga directo a la billetera del comercio y registra el código de operación o una captura.
-- El comercio confirma o rechaza. La plataforma no mueve dinero ni consulta billeteras.

-- Billetera del comercio por sede: celular y titular que verá el comprador.
ALTER TABLE branches
  ADD COLUMN wallet_phone text CHECK (wallet_phone IS NULL OR wallet_phone ~ '^9[0-9]{8}$'),
  ADD COLUMN wallet_holder text CHECK (wallet_holder IS NULL OR length(wallet_holder) BETWEEN 3 AND 80);

-- Estado del pago digital del pedido. NULL para efectivo.
ALTER TABLE orders
  ADD COLUMN payment_state text CHECK (payment_state IN ('por_pagar','por_confirmar','confirmado','rechazado')),
  ADD COLUMN payment_confirmed_at timestamptz,
  ADD COLUMN payment_confirmed_by text;

CREATE FUNCTION orders_estado_pago_inicial() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.payment_state := CASE WHEN NEW.payment_method IN ('yape','plin') THEN 'por_pagar' END;
  NEW.payment_confirmed_at := NULL;
  NEW.payment_confirmed_by := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_estado_pago_inicial BEFORE INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_estado_pago_inicial();

-- Pedidos digitales previos: los abiertos esperan pago; los cerrados se dan por cobrados al entregar.
UPDATE orders SET payment_state = 'por_pagar' WHERE payment_method IN ('yape','plin') AND status NOT IN ('recogido','entregado');
UPDATE orders SET payment_state = 'confirmado', payment_confirmed_at = now(), payment_confirmed_by = 'migracion-018'
  WHERE payment_method IN ('yape','plin') AND status IN ('recogido','entregado');
ALTER TABLE orders
  ADD CONSTRAINT orders_pago_digital CHECK ((payment_method = 'efectivo') = (payment_state IS NULL)),
  ADD CONSTRAINT orders_pago_confirmado CHECK ((payment_state IS NOT DISTINCT FROM 'confirmado') = (payment_confirmed_at IS NOT NULL));

-- Comprobantes enviados por el comprador. Uno pendiente a la vez por pedido; se conservan los rechazados.
CREATE TABLE payment_proofs (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id),
  branch_id text NOT NULL REFERENCES branches(id),
  operation_code text CHECK (operation_code IS NULL OR operation_code ~ '^[0-9]{4,20}$'),
  capture bytea,
  CHECK (operation_code IS NOT NULL OR capture IS NOT NULL),
  created_at timestamptz NOT NULL DEFAULT now(),
  attempt uuid NOT NULL UNIQUE,
  request_hash text NOT NULL,
  decision text CHECK (decision IN ('confirmado','rechazado')),
  reason text CHECK (reason IS NULL OR length(reason) <= 300),
  decided_by text,
  decided_at timestamptz,
  CHECK ((decision IS NULL) = (decided_at IS NULL)),
  CHECK (decision IS DISTINCT FROM 'rechazado' OR reason IS NOT NULL)
);
CREATE UNIQUE INDEX payment_proofs_uno_pendiente ON payment_proofs(order_id) WHERE decision IS NULL;
CREATE INDEX payment_proofs_codigo ON payment_proofs(branch_id, operation_code) WHERE operation_code IS NOT NULL;

-- Las entregas con pago digital confirmado antes de la entrega no generan efectivo que el aliado deba rendir.
CREATE OR REPLACE VIEW entregas_para_liquidar AS
  SELECT o.reference AS referencia, o.branch_id AS sede, o.origin AS origen, t.delivered_at AS entregado_en,
    o.total_cents::bigint AS productos_centimos, t.fee_cents::bigint AS envio_centimos,
    t.carrier_cents::bigint AS operador_centimos, (o.total_cents::bigint * o.rate_bps + 5000) / 10000 AS comision_centimos,
    o.payment_method AS medio_pago, COALESCE(o.payment_state = 'confirmado' AND o.payment_confirmed_at <= t.delivered_at, false) AS prepagado
  FROM orders o JOIN delivery_trips t ON t.order_id = o.id WHERE t.state = 'entregado';
