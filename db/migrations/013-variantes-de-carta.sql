ALTER TABLE products
  ADD COLUMN IF NOT EXISTS option_groups jsonb NOT NULL DEFAULT '[]'::jsonb,
  DROP CONSTRAINT IF EXISTS products_option_groups_es_arreglo,
  ADD CONSTRAINT products_option_groups_es_arreglo CHECK (jsonb_typeof(option_groups) = 'array');

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS line_key text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS selected_options jsonb NOT NULL DEFAULT '[]'::jsonb,
  DROP CONSTRAINT IF EXISTS order_items_selected_options_es_arreglo,
  ADD CONSTRAINT order_items_selected_options_es_arreglo CHECK (jsonb_typeof(selected_options) = 'array');

UPDATE order_items SET line_key = product_id WHERE line_key = '';

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_pkey;
ALTER TABLE order_items ADD PRIMARY KEY (order_id, line_key);
