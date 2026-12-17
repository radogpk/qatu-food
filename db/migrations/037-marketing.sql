-- 037 · Marketing administrable: banners, colecciones, promociones, presupuesto, referidos, saldo promocional, sellos, novedades y medición

CREATE TABLE marketing_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  alt_text text NOT NULL,
  image_bytes bytea,
  image_sha256 text,
  bg_color text NOT NULL DEFAULT '#FF4D00',
  target_type text NOT NULL DEFAULT 'ninguno' CHECK (target_type IN ('local','vertical','coleccion','cupon','ninguno')),
  target_value text NOT NULL DEFAULT '',
  vertical_id text,
  zone text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX marketing_banners_active_idx ON marketing_banners (active, sort_order, starts_at, ends_at);

CREATE TABLE marketing_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  kind text NOT NULL CHECK (kind IN ('manual','auto')),
  rule_type text CHECK (rule_type IS NULL OR rule_type IN ('precio_max','vertical','nuevos_30d','mejor_valorados')),
  rule_param text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketing_collection_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid NOT NULL REFERENCES marketing_collections(id) ON DELETE CASCADE,
  branch_id text NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  product_id text,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE INDEX marketing_collection_items_col_idx ON marketing_collection_items (collection_id, sort_order);

CREATE TABLE marketing_promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  payer text NOT NULL CHECK (payer IN ('local','plataforma','cofinanciada')),
  branch_id text REFERENCES branches(id) ON DELETE CASCADE,
  local_share_pct integer NOT NULL DEFAULT 100 CHECK (local_share_pct BETWEEN 0 AND 100),
  kind text NOT NULL CHECK (kind IN ('porcentaje','dos_por_uno','envio_gratis')),
  discount_pct integer NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 50),
  min_order_cents integer NOT NULL DEFAULT 0 CHECK (min_order_cents >= 0),
  product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  start_hour integer CHECK (start_hour IS NULL OR (start_hour BETWEEN 0 AND 23)),
  end_hour integer CHECK (end_hour IS NULL OR (end_hour BETWEEN 0 AND 23)),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX marketing_promotions_branch_idx ON marketing_promotions (branch_id, active, starts_at, ends_at);

CREATE TABLE marketing_budgets (
  month text PRIMARY KEY,
  cap_cents integer NOT NULL CHECK (cap_cents >= 0),
  spent_cents integer NOT NULL DEFAULT 0 CHECK (spent_cents >= 0),
  alert_80_sent_at timestamptz,
  cutoff_100_sent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketing_budget_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month text NOT NULL REFERENCES marketing_budgets(month) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('envio_gratis','cupon','cofinanciada','promo_plataforma','referido','ajuste')),
  order_id uuid REFERENCES orders(id),
  amount_cents integer NOT NULL,
  attempt text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketing_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  invitee_discount_cents integer NOT NULL DEFAULT 500 CHECK (invitee_discount_cents >= 0),
  referrer_reward_cents integer NOT NULL DEFAULT 500 CHECK (referrer_reward_cents >= 0),
  min_order_cents integer NOT NULL DEFAULT 2000 CHECK (min_order_cents >= 0),
  max_monthly_rewards integer NOT NULL DEFAULT 10 CHECK (max_monthly_rewards >= 1),
  promo_wallet_expiry_days integer NOT NULL DEFAULT 60 CHECK (promo_wallet_expiry_days >= 1),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO marketing_settings(id) VALUES(1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE marketing_referral_codes (
  buyer_phone text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketing_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_phone text NOT NULL,
  invitee_phone text NOT NULL UNIQUE,
  code text NOT NULL,
  order_id uuid REFERENCES orders(id),
  device_hash text NOT NULL DEFAULT '',
  address_norm text NOT NULL DEFAULT '',
  invitee_discount_cents integer NOT NULL DEFAULT 0,
  reward_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','premiado','revertido','rechazado')),
  reject_reason text NOT NULL DEFAULT '',
  rewarded_at timestamptz,
  reversed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX marketing_referrals_referrer_idx ON marketing_referrals (referrer_phone, created_at DESC);

CREATE TABLE marketing_stamp_programs (
  branch_id text PRIMARY KEY REFERENCES branches(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  target_stamps integer NOT NULL DEFAULT 5 CHECK (target_stamps BETWEEN 3 AND 10),
  reward_pct integer NOT NULL DEFAULT 15 CHECK (reward_pct BETWEEN 5 AND 30),
  min_order_cents integer NOT NULL DEFAULT 2000 CHECK (min_order_cents >= 0),
  expiry_days integer NOT NULL DEFAULT 90 CHECK (expiry_days BETWEEN 7 AND 365),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketing_stamp_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id text NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  buyer_phone text NOT NULL,
  stamps integer NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  last_stamp_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, buyer_phone)
);

CREATE TABLE marketing_consents (
  buyer_phone text PRIMARY KEY,
  accepted boolean NOT NULL DEFAULT false,
  accepted_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketing_news (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_phone text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  target_url text NOT NULL DEFAULT '/',
  read_at timestamptz,
  sent_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX marketing_news_phone_idx ON marketing_news (buyer_phone, created_at DESC);

CREATE TABLE marketing_metrics_daily (
  day date NOT NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('banner','coleccion','promo','envio_promo')),
  entity_id text NOT NULL,
  branch_id text NOT NULL DEFAULT '',
  impressions integer NOT NULL DEFAULT 0,
  taps integer NOT NULL DEFAULT 0,
  redemptions integer NOT NULL DEFAULT 0,
  attributed_orders integer NOT NULL DEFAULT 0,
  discount_cents integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, entity_type, entity_id, branch_id)
);

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS promo_id uuid REFERENCES marketing_promotions(id),
  ADD COLUMN IF NOT EXISTS promo_discount_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS promo_local_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS promo_platform_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referral_discount_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stamp_discount_cents integer NOT NULL DEFAULT 0;

ALTER TABLE carts
  ADD COLUMN IF NOT EXISTS referral_code text;

ALTER TABLE wallet_movements
  DROP CONSTRAINT IF EXISTS wallet_movements_kind_check;

ALTER TABLE wallet_movements
  ADD CONSTRAINT wallet_movements_kind_check
    CHECK (kind IN ('abono_soporte','abono_promo','uso_pedido','reverso','ajuste_admin','vencimiento_promo')),
  ADD COLUMN IF NOT EXISTS wallet_type text NOT NULL DEFAULT 'soporte' CHECK (wallet_type IN ('soporte','promo')),
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE INDEX IF NOT EXISTS wallet_movements_type_exp_idx ON wallet_movements (buyer_phone, wallet_type, expires_at);

-- Colección automática inicial y presupuesto del mes en curso para pruebas locales
INSERT INTO marketing_collections(slug, title, subtitle, kind, rule_type, rule_param, sort_order, active)
VALUES
  ('menos-de-15', 'Menos de S/ 15', 'Platos económicos cerca de ti', 'auto', 'precio_max', '1500', 1, true),
  ('mejor-valorados', 'Mejor valorados', 'Los favoritos de Huamanga', 'auto', 'mejor_valorados', '', 2, true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO marketing_budgets(month, cap_cents, spent_cents)
VALUES (to_char((now() AT TIME ZONE 'America/Lima')::date, 'YYYY-MM'), 500000, 0)
ON CONFLICT (month) DO NOTHING;
