-- 020 · Cupones de descuento del comercio.
-- El descuento se aplica solo a los productos (nunca al envío), lo asume el comercio y se congela en el pedido.
-- `orders.total_cents` queda como importe de productos ya descontado; la comisión se calcula sobre ese importe.
CREATE TABLE coupons (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES merchants(id),
  code text NOT NULL CHECK (code ~ '^[A-Z0-9]{4,20}$'),
  kind text NOT NULL CHECK (kind IN ('porcentaje','monto')),
  value integer NOT NULL CHECK ((kind = 'porcentaje' AND value BETWEEN 1 AND 50) OR (kind = 'monto' AND value BETWEEN 100 AND 50000)),
  min_cents integer NOT NULL DEFAULT 0 CHECK (min_cents BETWEEN 0 AND 1000000),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  max_uses integer CHECK (max_uses IS NULL OR max_uses BETWEEN 1 AND 100000),
  uses integer NOT NULL DEFAULT 0 CHECK (uses >= 0 AND (max_uses IS NULL OR uses <= max_uses)),
  active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, code)
);

-- Un uso por contacto (huella del celular o contacto normalizado) y cupón.
CREATE TABLE coupon_redemptions (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  coupon_id uuid NOT NULL REFERENCES coupons(id),
  contact_hash text NOT NULL,
  discount_cents integer NOT NULL CHECK (discount_cents > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (coupon_id, contact_hash)
);

ALTER TABLE carts ADD COLUMN coupon_code text;
ALTER TABLE orders ADD COLUMN discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0);
