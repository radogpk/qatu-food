-- 013 · Libro de Reclamaciones virtual (Ley 29571 y DS 011-2011-PCM con sus modificatorias).
-- Datos del proveedor exigidos en la hoja: razón social, RUC y domicilio del establecimiento.
ALTER TABLE merchants
  ADD COLUMN legal_name text,
  ADD COLUMN ruc text CHECK (ruc IS NULL OR ruc ~ '^(10|15|17|20)[0-9]{9}$');
-- Comercios ficticios de la demostración: identidad legal marcada como ficticia.
UPDATE merchants SET legal_name = 'Pollería Prueba S.A.C. (ficticia)', ruc = '20000000001' WHERE id = 'A' AND domain = 'polleria.test';
UPDATE merchants SET legal_name = 'Pizzería Prueba E.I.R.L. (ficticia)', ruc = '20000000002' WHERE id = 'B' AND domain = 'pizzeria.test';

-- Feriados nacionales para el cómputo de días hábiles. Revisar cada año con el calendario oficial.
CREATE TABLE feriados (dia date PRIMARY KEY, nombre text NOT NULL);
INSERT INTO feriados(dia, nombre) VALUES
  ('2026-01-01','Año Nuevo'), ('2026-04-02','Jueves Santo'), ('2026-04-03','Viernes Santo'), ('2026-05-01','Día del Trabajo'),
  ('2026-06-07','Batalla de Arica y Día de la Bandera'), ('2026-06-29','San Pedro y San Pablo'), ('2026-07-23','Día de la Fuerza Aérea'),
  ('2026-07-28','Fiestas Patrias'), ('2026-07-29','Fiestas Patrias'), ('2026-08-06','Batalla de Junín'), ('2026-08-30','Santa Rosa de Lima'),
  ('2026-10-08','Combate de Angamos'), ('2026-11-01','Todos los Santos'), ('2026-12-08','Inmaculada Concepción'),
  ('2026-12-09','Batalla de Ayacucho'), ('2026-12-25','Navidad'),
  ('2027-01-01','Año Nuevo'), ('2027-03-25','Jueves Santo'), ('2027-03-26','Viernes Santo'), ('2027-05-01','Día del Trabajo'),
  ('2027-06-07','Batalla de Arica y Día de la Bandera'), ('2027-06-29','San Pedro y San Pablo'), ('2027-07-23','Día de la Fuerza Aérea'),
  ('2027-07-28','Fiestas Patrias'), ('2027-07-29','Fiestas Patrias'), ('2027-08-06','Batalla de Junín'), ('2027-08-30','Santa Rosa de Lima'),
  ('2027-10-08','Combate de Angamos'), ('2027-11-01','Todos los Santos'), ('2027-12-08','Inmaculada Concepción'),
  ('2027-12-09','Batalla de Ayacucho'), ('2027-12-25','Navidad');

-- Correlativo por proveedor y año, sin huecos: se reserva en la misma transacción del registro.
CREATE TABLE complaint_counters (
  provider text NOT NULL, anio integer NOT NULL, ultimo integer NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, anio)
);

CREATE TABLE complaints (
  id uuid PRIMARY KEY,
  provider text NOT NULL,                       -- 'AYP' (servicio de la plataforma) o id del comercio
  merchant_id text REFERENCES merchants(id),
  branch_id text REFERENCES branches(id),
  numero text NOT NULL UNIQUE,                  -- p. ej. A-000001-2026
  anio integer NOT NULL,
  correlativo integer NOT NULL,
  proveedor jsonb NOT NULL,                     -- razón social, RUC y domicilio vigentes al registrar
  tipo text NOT NULL CHECK (tipo IN ('reclamo','queja')),
  consumidor jsonb NOT NULL,
  bien_tipo text NOT NULL CHECK (bien_tipo IN ('producto','servicio')),
  monto_cents integer CHECK (monto_cents IS NULL OR monto_cents >= 0),
  descripcion_bien text NOT NULL,
  order_reference text,
  detalle text NOT NULL,
  pedido text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  vence_el date NOT NULL,                       -- 15 días hábiles
  conservar_hasta date NOT NULL,                -- al menos 2 años desde el registro
  respuesta text,
  respondido_en timestamptz,
  respondido_por text,
  tracking_hash text NOT NULL UNIQUE,
  attempt uuid NOT NULL,
  request_hash text NOT NULL,
  UNIQUE (provider, anio, correlativo),
  UNIQUE (attempt),
  CHECK ((respuesta IS NULL) = (respondido_en IS NULL)),
  CHECK (provider = 'AYP' OR provider = merchant_id)
);
CREATE INDEX complaints_pendientes ON complaints(provider, vence_el) WHERE respuesta IS NULL;

-- Integridad: la hoja no cambia; solo se registra una única respuesta. No se borra antes de conservar_hasta.
CREATE FUNCTION complaints_integridad() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.conservar_hasta > current_date THEN
      RAISE EXCEPTION 'La hoja % debe conservarse hasta %.', OLD.numero, OLD.conservar_hasta;
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.respuesta IS NOT NULL THEN
    RAISE EXCEPTION 'La hoja % ya fue respondida y no admite cambios.', OLD.numero;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['respuesta','respondido_en','respondido_por']) <> (to_jsonb(OLD) - ARRAY['respuesta','respondido_en','respondido_por']) THEN
    RAISE EXCEPTION 'Los datos de la hoja % no se pueden modificar.', OLD.numero;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER complaints_integridad BEFORE UPDATE OR DELETE ON complaints
  FOR EACH ROW EXECUTE FUNCTION complaints_integridad();

-- Bandeja de correo simulada: en la versión local no se envía nada; se guarda el mensaje para revisarlo.
CREATE TABLE correo_simulado (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  destinatario text NOT NULL,
  asunto text NOT NULL,
  cuerpo text NOT NULL,
  referencia text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);
