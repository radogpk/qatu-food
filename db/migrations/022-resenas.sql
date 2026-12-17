-- 018 · Reseñas de pedidos: una por pedido cerrado, con respuesta del comercio y moderación de la plataforma.
-- Lo público nunca muestra datos del comprador; el comentario se valida en el servidor para no publicar celulares ni correos.
CREATE TABLE order_reviews (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  merchant_id text NOT NULL REFERENCES merchants(id),
  branch_id text NOT NULL REFERENCES branches(id),
  carrier_id text REFERENCES delivery_carriers,
  food_stars smallint NOT NULL CHECK (food_stars BETWEEN 1 AND 5),
  delivery_stars smallint CHECK (delivery_stars BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR length(comment) BETWEEN 3 AND 280),
  created_at timestamptz NOT NULL DEFAULT now(),
  reply text CHECK (reply IS NULL OR length(reply) BETWEEN 3 AND 280),
  replied_at timestamptz,
  replied_by text,
  hidden_at timestamptz,
  hidden_by text,
  hidden_reason text,
  CHECK ((reply IS NULL) = (replied_at IS NULL)),
  CHECK ((hidden_at IS NULL) = (hidden_reason IS NULL)),
  CHECK (delivery_stars IS NULL OR carrier_id IS NOT NULL)
);
CREATE INDEX order_reviews_comercio ON order_reviews(merchant_id, created_at DESC);
CREATE INDEX order_reviews_aliado ON order_reviews(carrier_id) WHERE carrier_id IS NOT NULL;

ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_entidad_check;
ALTER TABLE admin_audit ADD CONSTRAINT admin_audit_entidad_check
  CHECK (entidad IN ('comercio','sede','personal','administrador','aliado','zona','recargo','resena'));
