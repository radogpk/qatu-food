-- 026 · Experiencia de delivery: verticales, tipos de cocina, pasillos y datos de la tarjeta del local.
-- `demo` marca los comercios de la semilla de demostración: el catálogo solo los muestra fuera de producción
-- o con AYP_DEMO=1, y la comprobación previa (025) bloquea esa variable.
ALTER TABLE merchants
  ADD COLUMN vertical text NOT NULL DEFAULT 'restaurantes'
    CHECK (vertical IN ('restaurantes','mercado','bodegas','licoreria','farmacia','pasteleria','mascotas')),
  ADD COLUMN cuisines text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(cuisines) <= 4 AND cuisines <@ ARRAY['pollo-a-la-brasa','pizza','hamburguesas','chifa','ayacuchana','ceviches','parrillas','postres','saludable','cafe']::text[]),
  ADD COLUMN logo text CHECK (logo IS NULL OR logo ~* '^/imagenes/([a-z0-9_-]+/)*[a-z0-9_-]+\.(jpe?g|png|webp|avif)$'),
  ADD COLUMN tagline text CHECK (tagline IS NULL OR length(tagline) BETWEEN 3 AND 80),
  ADD COLUMN min_order_cents integer NOT NULL DEFAULT 0 CHECK (min_order_cents BETWEEN 0 AND 100000),
  ADD COLUMN prep_minutes integer NOT NULL DEFAULT 25 CHECK (prep_minutes BETWEEN 5 AND 120),
  ADD COLUMN demo boolean NOT NULL DEFAULT false,
  -- Valoración y popularidad de partida, solo para la demostración; los comercios reales usan sus reseñas y pedidos.
  ADD COLUMN demo_rating numeric(2,1) CHECK (demo_rating IS NULL OR (demo AND demo_rating BETWEEN 1 AND 5)),
  ADD COLUMN demo_reviews integer CHECK (demo_reviews IS NULL OR (demo AND demo_reviews BETWEEN 0 AND 100000)),
  ADD COLUMN demo_orders integer CHECK (demo_orders IS NULL OR (demo AND demo_orders BETWEEN 0 AND 100000));

ALTER TABLE products
  ADD COLUMN aisle text CHECK (aisle IS NULL OR length(aisle) BETWEEN 2 AND 40),
  ADD COLUMN description text CHECK (description IS NULL OR length(description) BETWEEN 3 AND 160),
  ADD COLUMN unit text CHECK (unit IS NULL OR length(unit) BETWEEN 1 AND 20),
  ADD COLUMN stock integer CHECK (stock IS NULL OR stock >= 0),
  ADD COLUMN featured boolean NOT NULL DEFAULT false;

CREATE INDEX merchants_vertical ON merchants(vertical) WHERE published;
CREATE INDEX order_items_producto ON order_items(product_id);

-- Cupones que el comercio decide anunciar en la portada como promoción; los demás siguen siendo privados.
ALTER TABLE coupons ADD COLUMN public boolean NOT NULL DEFAULT false;

-- Búsqueda del comprador sin distinguir tildes ni mayúsculas (sin la extensión unaccent).
CREATE FUNCTION unaccent_simple(t text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
  $$ SELECT translate(lower(t), 'áéíóúüñàèìòù', 'aeiouunaeiou') $$;
