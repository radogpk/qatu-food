-- 040 Parte C · Modo ensayo público gratis en Ayacucho
ALTER TABLE merchants ADD COLUMN IF NOT EXISTS es_prueba boolean NOT NULL DEFAULT false;
ALTER TABLE delivery_riders ADD COLUMN IF NOT EXISTS es_prueba boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS es_prueba boolean NOT NULL DEFAULT false;
ALTER TABLE pilot_config ADD COLUMN IF NOT EXISTS invitation_code text;
