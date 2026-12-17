-- 023 · Varias ciudades. Cada sede pertenece a una ciudad; Huamanga es la inicial y recibe las sedes existentes.
CREATE TABLE cities (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z][a-z-]{1,28}[a-z]$'),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  region text NOT NULL CHECK (length(region) BETWEEN 2 AND 60),
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO cities(slug, name, region, active) VALUES ('huamanga', 'Huamanga', 'Ayacucho', true);

ALTER TABLE branches ADD COLUMN city text NOT NULL DEFAULT 'huamanga' REFERENCES cities(slug);
CREATE INDEX branches_city ON branches(city);

ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_entidad_check;
ALTER TABLE admin_audit ADD CONSTRAINT admin_audit_entidad_check
  CHECK (entidad IN ('comercio','sede','personal','administrador','aliado','zona','recargo','resena','estado_cuenta','pago','ciudad'));
