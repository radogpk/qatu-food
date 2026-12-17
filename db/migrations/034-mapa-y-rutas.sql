-- 034 · Decisiones de reparto (031): tope de efectivo S/ 300 y horario nocturno sin efectivo 22:00-05:00 activos por defecto.
ALTER TABLE delivery_carriers
  ALTER COLUMN cash_limit_cents SET DEFAULT 30000,
  ALTER COLUMN cash_night_from SET DEFAULT '22:00'::time,
  ALTER COLUMN cash_night_to SET DEFAULT '05:00'::time;

UPDATE delivery_carriers
   SET cash_limit_cents = COALESCE(cash_limit_cents, 30000),
       cash_night_from = '22:00'::time,
       cash_night_to = '05:00'::time
 WHERE cash_night_from IS NULL AND cash_night_to IS NULL;
