-- 022 · Planes y mensualidad del comercio.
-- Tarifario en src/lib/planes.ts. Nada se cobra en línea: el administrador emite el estado del mes y registra los pagos recibidos.
ALTER TABLE merchants ADD COLUMN accompaniment boolean NOT NULL DEFAULT false;

CREATE TABLE statements (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES merchants(id),
  period char(7) NOT NULL CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  plan text NOT NULL,
  fee_cents integer NOT NULL CHECK (fee_cents >= 0),
  accompaniment_cents integer NOT NULL CHECK (accompaniment_cents >= 0),
  commission_cents bigint NOT NULL CHECK (commission_cents >= 0),
  marketplace_orders integer NOT NULL CHECK (marketplace_orders >= 0),
  charges_cents integer NOT NULL CHECK (charges_cents >= 0),
  total_cents bigint NOT NULL CHECK (total_cents = fee_cents + accompaniment_cents + commission_cents + charges_cents),
  issued_by text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, period)
);

-- Cargos únicos (por ahora, la activación delegada: una por comercio). Se facturan en el primer estado emitido después.
CREATE TABLE merchant_charges (
  id uuid PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES merchants(id),
  kind text NOT NULL CHECK (kind IN ('activacion')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  statement_id uuid REFERENCES statements(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, kind)
);

-- Pagos registrados a mano; un error se anula con motivo y nunca se borra.
CREATE TABLE statement_payments (
  id uuid PRIMARY KEY,
  statement_id uuid NOT NULL REFERENCES statements(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  method text NOT NULL CHECK (method IN ('efectivo','yape','plin','transferencia')),
  reference text NOT NULL CHECK (length(reference) BETWEEN 1 AND 60),
  paid_on date NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by text,
  void_reason text,
  CHECK ((voided_at IS NULL) = (void_reason IS NULL))
);
CREATE INDEX statement_payments_statement ON statement_payments(statement_id);

ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_entidad_check;
ALTER TABLE admin_audit ADD CONSTRAINT admin_audit_entidad_check
  CHECK (entidad IN ('comercio','sede','personal','administrador','aliado','zona','recargo','resena','estado_cuenta','pago'));

-- Historial de cambios de plan (dueño o administrador). La cuota del mes es la mayor entre los planes vigentes en algún momento
-- del mes, para que un cambio justo antes de emitir no rebaje la mensualidad; la comisión ya va congelada en cada pedido.
CREATE TABLE plan_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES merchants(id),
  plan_before text NOT NULL,
  plan_after text NOT NULL,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plan_changes_merchant ON plan_changes(merchant_id, changed_at);
