# Plan técnico de la administración de la plataforma

La migración `db/migrations/016-administracion.sql` crea `platform_admins`, `platform_admin_sessions` y `admin_audit`. Un disparador rechaza `UPDATE` y `DELETE` sobre la auditoría. También añade a `staff` las columnas `active` y `must_change_password`, y a `merchants` la columna `created_at`.

- `src/lib/claves.ts` reúne el hash `scrypt`, la comparación en tiempo constante (también para usuarios inexistentes), la clave temporal legible (4×4 caracteres sin ambigüedades) y la política mínima de claves. `src/lib/planes.ts` centraliza planes y tasas, que también usa `src/gestion/carta.ts`.
- `src/gestion/sesion.ts` rechaza cuentas desactivadas y añade `debeCambiarClave` y `cambiarClave`. Tras un cambio cierra las demás sesiones. `personalActual` bloquea con `403 CAMBIO_CLAVE_REQUERIDO` salvo en la consulta de sesión y el cambio de clave.
- `src/admin/administracion.ts` contiene la sesión del administrador, las altas transaccionales con auditoría, la publicación validada, el restablecimiento y la (des)activación. Se expone en `src/app/api/v1/admin/[...ruta]/route.ts` con comprobación de origen y límite de ingreso.
- `src/app/admin/panel-admin.tsx` ofrece las vistas «Comercios», «Nuevo comercio» y «Auditoría». La clave temporal se muestra una vez en un bloque enfocado al inicio. `src/app/gestion/panel.tsx` presenta el formulario «Cambia tu clave» cuando corresponde.
- `scripts/db.mjs` añade el modo `admin` (`pnpm run admin:crear <usuario>`, clave en `AYP_CLAVE_ADMIN`) y el administrador ficticio de la demostración.

Fuera de alcance: alta de aliados de reparto desde la web (sigue por configuración local) y edición de dominios ya publicados. [Especificación](spec.md) · [Escenarios](aceptacion.md)
