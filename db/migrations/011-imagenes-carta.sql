CREATE TABLE imagenes_carta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio text NOT NULL REFERENCES merchants(id),
  nombre text NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 120),
  huella text NOT NULL,
  contenido bytea NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comercio, huella)
);
