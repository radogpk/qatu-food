-- 024 · Proveedores simulados: comprobantes de AYP a sus comercios, pasarela de pagos y notificaciones push.
-- Nada sale del equipo: los proveedores simulados solo escriben en estas tablas.

-- Pagos de mensualidad cobrados por la pasarela.
ALTER TABLE statement_payments DROP CONSTRAINT statement_payments_method_check;
ALTER TABLE statement_payments ADD CONSTRAINT statement_payments_method_check
  CHECK (method IN ('efectivo','yape','plin','transferencia','pasarela'));

-- Correlativo sin huecos por serie: se toma con bloqueo de fila dentro de la transacción del pago.
CREATE TABLE invoice_series (
  series text PRIMARY KEY CHECK (series IN ('F001','B001','FC01','BC01')),
  last_number integer NOT NULL DEFAULT 0 CHECK (last_number >= 0)
);
INSERT INTO invoice_series(series) VALUES ('F001'), ('B001'), ('FC01'), ('BC01');

CREATE TABLE invoices (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('factura','boleta','nota_credito')),
  series text NOT NULL REFERENCES invoice_series(series),
  number integer NOT NULL CHECK (number > 0),
  merchant_id text NOT NULL REFERENCES merchants(id),
  payment_id uuid NOT NULL REFERENCES statement_payments(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  customer_doc text,
  customer_name text NOT NULL,
  refers_to uuid REFERENCES invoices(id),
  state text NOT NULL DEFAULT 'pendiente' CHECK (state IN ('pendiente','aceptado')),
  provider text NOT NULL,
  provider_code text,
  provider_hash text,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  UNIQUE (series, number),
  CHECK ((kind = 'nota_credito') = (refers_to IS NOT NULL)),
  CHECK ((state = 'aceptado') = (accepted_at IS NOT NULL AND provider_code IS NOT NULL))
);
-- Un comprobante por pago y, como máximo, una nota de crédito por comprobante.
CREATE UNIQUE INDEX invoices_un_comprobante ON invoices(payment_id) WHERE kind <> 'nota_credito';
CREATE UNIQUE INDEX invoices_una_nota ON invoices(refers_to) WHERE refers_to IS NOT NULL;

-- Intenciones de pago en línea de la mensualidad.
CREATE TABLE payment_intents (
  id uuid PRIMARY KEY,
  statement_id uuid NOT NULL REFERENCES statements(id),
  merchant_id text NOT NULL REFERENCES merchants(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  state text NOT NULL DEFAULT 'creada' CHECK (state IN ('creada','aprobada','rechazada','conflicto','vencida')),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  resolved_at timestamptz,
  payment_id uuid REFERENCES statement_payments(id),
  provider_operation text,
  CHECK ((state = 'aprobada') = (payment_id IS NOT NULL))
);
CREATE INDEX payment_intents_estado ON payment_intents(state, created_at DESC);

-- Dispositivos registrados desde el seguimiento de un pedido y mensajes push simulados.
CREATE TABLE push_devices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id),
  device_token text NOT NULL CHECK (length(device_token) BETWEEN 20 AND 200),
  platform text NOT NULL CHECK (platform IN ('android','ios','web')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, device_token)
);
CREATE TABLE push_simulado (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id bigint NOT NULL REFERENCES push_devices(id),
  titulo text NOT NULL,
  cuerpo text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_simulado_reciente ON push_simulado(id DESC);

-- Un mensaje por dispositivo cuando cambia el estado del pedido o de su pago digital. Solo la referencia: sin nombre,
-- contacto ni importes.
CREATE FUNCTION orders_push_simulado() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  texto text;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    texto := CASE NEW.status
      WHEN 'confirmado' THEN 'El local confirmó tu pedido.'
      WHEN 'en preparación' THEN 'Tu pedido se está preparando.'
      WHEN 'listo' THEN 'Tu pedido está listo.'
      WHEN 'recogido' THEN 'Pedido recogido. ¡Buen provecho!'
      WHEN 'entregado' THEN 'Pedido entregado. ¡Buen provecho!'
      WHEN 'rechazado' THEN 'El local no pudo aceptar tu pedido.'
      WHEN 'cancelado' THEN 'Tu pedido fue cancelado.'
    END;
  ELSIF NEW.payment_state IS DISTINCT FROM OLD.payment_state THEN
    texto := CASE NEW.payment_state
      WHEN 'confirmado' THEN 'El local confirmó tu pago.'
      WHEN 'rechazado' THEN 'El local no pudo confirmar tu pago. Revisa el seguimiento.'
    END;
  END IF;
  IF texto IS NOT NULL THEN
    INSERT INTO push_simulado(device_id, titulo, cuerpo)
      SELECT d.id, 'Pedido ' || NEW.reference, texto FROM push_devices d WHERE d.order_id = NEW.id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER orders_push_simulado AFTER UPDATE OF status, payment_state ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_push_simulado();

ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_entidad_check;
ALTER TABLE admin_audit ADD CONSTRAINT admin_audit_entidad_check
  CHECK (entidad IN ('comercio','sede','personal','administrador','aliado','zona','recargo','resena','estado_cuenta','pago','ciudad','comprobante','intencion_pago'));
