CREATE TABLE merchants (
    id text PRIMARY KEY,
    name text NOT NULL,
    slug text NOT NULL UNIQUE,
    domain text NOT NULL UNIQUE,
    design text NOT NULL,
    plan text NOT NULL,
    rate_bps integer NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000),
    published boolean NOT NULL DEFAULT false
);
CREATE TABLE branches (
    id text PRIMARY KEY,
    merchant_id text NOT NULL REFERENCES merchants(id),
    name text NOT NULL,
    address text NOT NULL,
    direct_entry_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    market_entry_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
);
CREATE TABLE products (
    id text PRIMARY KEY,
    branch_id text NOT NULL REFERENCES branches(id),
    name text NOT NULL,
    price_cents integer NOT NULL CHECK (price_cents >= 0),
    available boolean NOT NULL,
    UNIQUE (id, branch_id)
);
CREATE TABLE staff (
    id text PRIMARY KEY,
    login text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('dueno','encargado','cocina')),
    branch_id text NOT NULL REFERENCES branches(id)
);
CREATE TABLE staff_sessions (
    token_hash text PRIMARY KEY,
    staff_id text NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE TABLE carts (
    token_hash text PRIMARY KEY,
    branch_id text NOT NULL REFERENCES branches(id),
    origin text NOT NULL CHECK (origin IN ('directo','marketplace')),
    revision uuid,
    items jsonb NOT NULL DEFAULT '[]',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(token_hash, branch_id)
);
CREATE TABLE orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    reference text NOT NULL UNIQUE,
    branch_id text NOT NULL REFERENCES branches(id),
    origin text NOT NULL CHECK (origin IN ('directo','marketplace')),
    status text NOT NULL CHECK (status IN ('recibido','confirmado','en preparación','listo','recogido','rechazado','cancelado')),
    buyer_name text NOT NULL,
    buyer_contact text NOT NULL,
    total_cents integer NOT NULL CHECK (total_cents >= 0),
    plan text NOT NULL,
    rate_bps integer NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000),
    created_at timestamptz NOT NULL DEFAULT now(),
    cart_hash text NOT NULL UNIQUE,
    attempt text NOT NULL,
    request_hash text NOT NULL,
    tracking_hash text NOT NULL UNIQUE,
    pickup_address text NOT NULL,
    FOREIGN KEY (cart_hash, branch_id) REFERENCES carts(token_hash, branch_id),
    UNIQUE (id, branch_id)
);
CREATE TABLE order_items (
    order_id uuid NOT NULL,
    product_id text NOT NULL,
    branch_id text NOT NULL,
    name text NOT NULL,
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_cents integer NOT NULL CHECK (unit_cents >= 0),
    PRIMARY KEY (order_id, product_id),
    FOREIGN KEY (order_id, branch_id) REFERENCES orders(id, branch_id),
    FOREIGN KEY (product_id, branch_id) REFERENCES products(id, branch_id)
);
CREATE TABLE order_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id uuid NOT NULL REFERENCES orders(id),
    status text NOT NULL,
    actor text NOT NULL,
    reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (order_id, status)
);
CREATE TABLE ledger (
    order_id uuid NOT NULL REFERENCES orders(id),
    kind text NOT NULL CHECK (kind IN ('pago','comision')),
    amount_cents integer NOT NULL CHECK (amount_cents >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (order_id, kind)
);
CREATE INDEX orders_branch_time ON orders(branch_id, created_at DESC);
