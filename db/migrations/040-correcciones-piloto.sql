-- 037 · Correcciones de la 036: 2FA obligatorio, repartidores pendientes, rotación de clave y aceptación legal

ALTER TABLE admin_totp
  ADD COLUMN last_step bigint,
  ADD COLUMN key_version integer NOT NULL DEFAULT 1;

ALTER TABLE driver_documents
  ADD COLUMN key_version integer NOT NULL DEFAULT 1;

ALTER TABLE delivery_riders
  ALTER COLUMN docs_status SET DEFAULT 'pendiente',
  ALTER COLUMN training_completed SET DEFAULT false,
  ALTER COLUMN training_checklist SET DEFAULT '{"efectivo":false,"seguridad":false,"trato":false}'::jsonb,
  ADD COLUMN legal_version text;

ALTER TABLE merchants
  ADD COLUMN legal_version text;

ALTER TABLE orders
  ADD COLUMN legal_version text;

ALTER TABLE admin_audit
  DROP CONSTRAINT IF EXISTS admin_audit_entidad_check;
ALTER TABLE admin_audit
  ADD CONSTRAINT admin_audit_entidad_check
  CHECK (entidad IN (
    'comercio','sede','personal','administrador','aliado','zona','recargo','resena',
    'estado_cuenta','pago','ciudad','comprobante','intencion_pago','promocion',
    'envio','tarifa_envios','repartidor','documento'
  ));
