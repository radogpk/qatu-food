-- 012 · Administración de la plataforma: cuentas de AYP, sesiones propias y auditoría inmutable.
CREATE TABLE platform_admins (
  id text PRIMARY KEY,
  login text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE platform_admin_sessions (
  token_hash text PRIMARY KEY,
  admin_id text NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE admin_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL,
  accion text NOT NULL,
  entidad text NOT NULL CHECK (entidad IN ('comercio','sede','personal','administrador')),
  entidad_id text NOT NULL,
  comercio_id text,
  antes jsonb,
  despues jsonb,
  motivo text,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_comercio ON admin_audit(comercio_id, id DESC);

-- La auditoría solo admite altas: ni actualización ni borrado.
CREATE FUNCTION admin_audit_solo_altas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La auditoría de administración no admite cambios ni borrados.';
END $$;
CREATE TRIGGER admin_audit_inmutable BEFORE UPDATE OR DELETE ON admin_audit
  FOR EACH ROW EXECUTE FUNCTION admin_audit_solo_altas();

-- Personal: desactivación sin borrar historial y cambio obligatorio tras un restablecimiento.
ALTER TABLE staff
  ADD COLUMN active boolean NOT NULL DEFAULT true,
  ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE merchants ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
