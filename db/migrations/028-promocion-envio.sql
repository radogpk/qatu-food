-- 027 · Envío gratis como promoción de Qatu Food. La plataforma asume el envío: el comprador paga menos (o nada),
-- el aliado cobra su tarifa completa y el comercio no recibe descuento. El costo queda en el viaje (promo_cents),
-- en la liquidación y en la caja del fundador como gasto promocional.
CREATE TABLE delivery_promotions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  zone text,                                        -- NULL: todas las zonas
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  min_order_cents integer NOT NULL DEFAULT 0 CHECK (min_order_cents BETWEEN 0 AND 1000000),
  max_per_order_cents integer CHECK (max_per_order_cents IS NULL OR max_per_order_cents BETWEEN 1 AND 100000),  -- NULL: todo el envío
  budget_cents integer CHECK (budget_cents IS NULL OR budget_cents BETWEEN 1 AND 100000000),                  -- NULL: sin tope total
  active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on AND ends_on <= starts_on + 366)
);
CREATE INDEX delivery_promotions_vigentes ON delivery_promotions(starts_on, ends_on) WHERE active;

-- fee_cents sigue siendo lo que paga el comprador por el envío; promo_cents es lo que asume la plataforma.
-- Lista del envío = fee_cents + promo_cents, y el aliado puede cobrar más de lo que pagó el comprador.
ALTER TABLE delivery_trips ADD COLUMN promo_cents integer NOT NULL DEFAULT 0 CHECK (promo_cents >= 0);
ALTER TABLE delivery_trips ADD COLUMN promo_id bigint REFERENCES delivery_promotions(id);
-- delivery_trips_check era «carrier_cents BETWEEN 0 AND fee_cents» (005).
ALTER TABLE delivery_trips DROP CONSTRAINT delivery_trips_check;
ALTER TABLE delivery_trips ADD CONSTRAINT delivery_trips_carrier_cents_check CHECK (carrier_cents BETWEEN 0 AND fee_cents + promo_cents);
ALTER TABLE delivery_trips ADD CONSTRAINT delivery_trips_promo_check CHECK ((promo_cents = 0) = (promo_id IS NULL));
CREATE INDEX delivery_trips_promo ON delivery_trips(promo_id) WHERE promo_id IS NOT NULL;

CREATE OR REPLACE VIEW entregas_para_liquidar AS
  SELECT o.reference AS referencia, o.branch_id AS sede, o.origin AS origen, t.delivered_at AS entregado_en,
    o.total_cents::bigint AS productos_centimos, t.fee_cents::bigint AS envio_centimos,
    t.carrier_cents::bigint AS operador_centimos, (o.total_cents::bigint * o.rate_bps + 5000) / 10000 AS comision_centimos,
    o.payment_method AS medio_pago, COALESCE(o.payment_state = 'confirmado' AND o.payment_confirmed_at <= t.delivered_at, false) AS prepagado,
    t.promo_cents::bigint AS promocion_centimos
  FROM orders o JOIN delivery_trips t ON t.order_id = o.id WHERE t.state = 'entregado';

-- Caja del fundador: el envío gratis es un gasto promocional; el servicio Envíos (029) es un ingreso sin comercio.
ALTER TABLE caja_plataforma DROP CONSTRAINT caja_plataforma_concepto_check;
ALTER TABLE caja_plataforma ADD CONSTRAINT caja_plataforma_concepto_check CHECK (concepto IN (
  'alta', 'mensualidad', 'renovacion', 'web', 'soporte', 'comision_cobrada', 'despacho_cobrado', 'envio_paqueteria',
  'incentivo', 'costo_comercio', 'costo_reparto', 'gasto_comun', 'promocion_envio', 'retiro_fundador'));

ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_entidad_check;
ALTER TABLE admin_audit ADD CONSTRAINT admin_audit_entidad_check
  CHECK (entidad IN ('comercio','sede','personal','administrador','aliado','zona','recargo','resena','estado_cuenta','pago','ciudad',
    'comprobante','intencion_pago','promocion','envio','tarifa_envios'));
