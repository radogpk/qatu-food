ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS external_summary text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS external_attempt text;

CREATE UNIQUE INDEX IF NOT EXISTS orders_branch_external_attempt_idx
  ON orders(branch_id, external_attempt)
  WHERE external_attempt IS NOT NULL;
