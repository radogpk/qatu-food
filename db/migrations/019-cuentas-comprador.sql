-- 015 · Cuentas de comprador con celular y código de un solo uso.
-- En la versión local el código no se envía por SMS: queda en una bandeja simulada visible en /admin y en la consola.
-- Comprar como invitado sigue siendo posible.

CREATE TABLE buyers (
  id uuid PRIMARY KEY,
  phone text NOT NULL UNIQUE CHECK (phone ~ '^9[0-9]{8}$'),
  name text CHECK (name IS NULL OR length(name) BETWEEN 2 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

-- Códigos de ingreso: solo se guarda su huella; vencen a los 10 minutos y admiten 5 intentos.
CREATE TABLE buyer_codes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone text NOT NULL CHECK (phone ~ '^9[0-9]{8}$'),
  code_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  used_at timestamptz
);
CREATE INDEX buyer_codes_telefono ON buyer_codes(phone, created_at DESC);

CREATE TABLE buyer_sessions (
  token_hash text PRIMARY KEY,
  buyer_id uuid NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX buyer_sessions_comprador ON buyer_sessions(buyer_id);

CREATE TABLE buyer_addresses (
  id uuid PRIMARY KEY,
  buyer_id uuid NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(label) BETWEEN 2 AND 30),
  address text NOT NULL CHECK (length(address) BETWEEN 5 AND 160),
  reference text CHECK (reference IS NULL OR length(reference) <= 160),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX buyer_addresses_comprador ON buyer_addresses(buyer_id, created_at);

-- Pedido asociado a una cuenta (opcional).
ALTER TABLE orders ADD COLUMN buyer_id uuid REFERENCES buyers(id);
CREATE INDEX orders_comprador ON orders(buyer_id, created_at DESC) WHERE buyer_id IS NOT NULL;

-- Bandeja de SMS simulada: nada sale del equipo.
CREATE TABLE sms_simulado (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  destinatario text NOT NULL,
  cuerpo text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);
