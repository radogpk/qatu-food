-- 035 · Soporte e incidencias: casos, evidencia WebP, chat del pedido, saldo Qatu (libro mayor),
-- cancelación automática y reglas configurables.

CREATE TABLE support_rules (
  id integer PRIMARY KEY CHECK (id = 1),
  auto_limit_cents integer NOT NULL DEFAULT 6000 CHECK (auto_limit_cents BETWEEN 0 AND 50000),
  auto_max_30d integer NOT NULL DEFAULT 3 CHECK (auto_max_30d BETWEEN 0 AND 20),
  report_window_hours integer NOT NULL DEFAULT 48 CHECK (report_window_hours BETWEEN 1 AND 720),
  merchant_accept_minutes integer NOT NULL DEFAULT 5 CHECK (merchant_accept_minutes BETWEEN 1 AND 60),
  sla_first_response_minutes integer NOT NULL DEFAULT 15 CHECK (sla_first_response_minutes BETWEEN 1 AND 240),
  chat_retention_days integer NOT NULL DEFAULT 90 CHECK (chat_retention_days BETWEEN 7 AND 365),
  updated_by text NOT NULL DEFAULT 'sistema',
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO support_rules(id) VALUES (1) ON CONFLICT DO NOTHING;

ALTER TABLE carts
  ADD COLUMN use_wallet boolean NOT NULL DEFAULT false,
  ADD COLUMN wallet_cents integer NOT NULL DEFAULT 0 CHECK (wallet_cents >= 0);

ALTER TABLE orders
  ADD COLUMN wallet_cents integer NOT NULL DEFAULT 0 CHECK (wallet_cents >= 0),
  ADD COLUMN accept_deadline_at timestamptz,
  ADD COLUMN cancelled_by text CHECK (cancelled_by IS NULL OR cancelled_by IN ('comprador','sistema_timeout','soporte','comercio')),
  ADD COLUMN cancel_reason text;

CREATE TABLE support_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  target_type text NOT NULL CHECK (target_type IN ('pedido','envio')),
  order_id uuid REFERENCES orders(id) ON DELETE CASCADE,
  parcel_id uuid REFERENCES parcels(id) ON DELETE CASCADE,
  branch_id text REFERENCES branches(id),
  carrier_id text REFERENCES delivery_carriers(id),
  buyer_name text NOT NULL,
  buyer_contact text NOT NULL,
  buyer_phone text NOT NULL,
  reason text NOT NULL CHECK (reason IN (
    'falta_producto','producto_equivocado','danado','mal_estado','no_llego',
    'demora_excesiva','cobro_incorrecto','problema_repartidor','otro',
    'paquete_danado','no_recogido','no_entregado'
  )),
  description text NOT NULL DEFAULT '',
  affected_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  requested_amount_cents integer NOT NULL DEFAULT 0 CHECK (requested_amount_cents >= 0),
  approved_amount_cents integer NOT NULL DEFAULT 0 CHECK (approved_amount_cents >= 0),
  compensation_type text NOT NULL DEFAULT 'saldo_qatu' CHECK (compensation_type IN ('saldo_qatu','devolucion_yape','devolucion_plin','ninguna')),
  refund_operation_number text,
  cost_bearer text CHECK (cost_bearer IS NULL OR cost_bearer IN ('comercio','operador','plataforma')),
  status text NOT NULL DEFAULT 'abierto' CHECK (status IN ('abierto','en_revision','esperando_comprador','resuelto','rechazado')),
  priority text NOT NULL DEFAULT 'media' CHECK (priority IN ('baja','media','alta','urgente')),
  auto_resolved boolean NOT NULL DEFAULT false,
  escalated_claim_id uuid,
  internal_notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  first_response_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((target_type = 'pedido' AND order_id IS NOT NULL) OR (target_type = 'envio' AND parcel_id IS NOT NULL))
);

CREATE INDEX support_cases_buyer_phone_idx ON support_cases (buyer_phone, created_at DESC);
CREATE INDEX support_cases_branch_idx ON support_cases (branch_id, created_at DESC);
CREATE INDEX support_cases_carrier_idx ON support_cases (carrier_id, created_at DESC);
CREATE INDEX support_cases_status_idx ON support_cases (status, priority, created_at DESC);

CREATE TABLE support_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES support_cases(id) ON DELETE CASCADE,
  content bytea NOT NULL,
  sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wallet_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_phone text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('abono_soporte','uso_pedido','reverso','ajuste_admin')),
  amount_cents integer NOT NULL CHECK (amount_cents <> 0),
  order_id uuid REFERENCES orders(id),
  case_id uuid REFERENCES support_cases(id),
  attempt text,
  note text NOT NULL DEFAULT '',
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX wallet_movements_phone_idx ON wallet_movements (buyer_phone, created_at DESC);
CREATE UNIQUE INDEX wallet_movements_attempt_uidx ON wallet_movements (buyer_phone, attempt) WHERE attempt IS NOT NULL;

CREATE TABLE order_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('pedido','envio')),
  order_id uuid REFERENCES orders(id) ON DELETE CASCADE,
  parcel_id uuid REFERENCES parcels(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('comprador_local','comprador_repartidor')),
  sender_role text NOT NULL CHECK (sender_role IN ('comprador','local','repartidor')),
  body text NOT NULL,
  anonymized boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((target_type = 'pedido' AND order_id IS NOT NULL) OR (target_type = 'envio' AND parcel_id IS NOT NULL))
);

CREATE INDEX order_chat_order_idx ON order_chat_messages (order_id, channel, created_at);
CREATE INDEX order_chat_parcel_idx ON order_chat_messages (parcel_id, channel, created_at);
