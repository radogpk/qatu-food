-- 029 · La administración audita altas, suspensiones y bajas de repartidores.
ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_entidad_check;
ALTER TABLE admin_audit ADD CONSTRAINT admin_audit_entidad_check
  CHECK (entidad IN ('comercio','sede','personal','administrador','aliado','zona','recargo','resena','estado_cuenta','pago','ciudad',
    'comprobante','intencion_pago','promocion','envio','tarifa_envios','repartidor'));
