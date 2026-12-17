ALTER TABLE branches
  ADD COLUMN payment_methods text[] NOT NULL DEFAULT ARRAY['efectivo', 'yape', 'plin']
  CHECK (
    cardinality(payment_methods) BETWEEN 1 AND 3
    AND payment_methods <@ ARRAY['efectivo', 'yape', 'plin']::text[]
  );

ALTER TABLE carts
  ADD COLUMN payment_method text NOT NULL DEFAULT 'efectivo'
    CHECK (payment_method IN ('efectivo', 'yape', 'plin')),
  ADD COLUMN cash_tendered_cents integer
    CHECK (cash_tendered_cents IS NULL OR (cash_tendered_cents >= 0 AND payment_method = 'efectivo'));

ALTER TABLE orders
  ADD COLUMN payment_method text NOT NULL DEFAULT 'efectivo'
    CHECK (payment_method IN ('efectivo', 'yape', 'plin')),
  ADD COLUMN cash_tendered_cents integer
    CHECK (cash_tendered_cents IS NULL OR (cash_tendered_cents >= 0 AND payment_method = 'efectivo'));

CREATE OR REPLACE VIEW entregas_para_liquidar AS
  SELECT o.reference AS referencia, o.branch_id AS sede, o.origin AS origen, t.delivered_at AS entregado_en,
    o.total_cents::bigint AS productos_centimos, t.fee_cents::bigint AS envio_centimos,
    t.carrier_cents::bigint AS operador_centimos, (o.total_cents::bigint * o.rate_bps + 5000) / 10000 AS comision_centimos,
    o.payment_method AS medio_pago
  FROM orders o JOIN delivery_trips t ON t.order_id = o.id WHERE t.state = 'entregado';
