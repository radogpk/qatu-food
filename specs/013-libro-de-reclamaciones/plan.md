# Plan técnico del Libro de Reclamaciones

La migración `db/migrations/017-libro-reclamaciones.sql` añade a `merchants` la razón social (`legal_name`) y el RUC (validado: 11 dígitos que empiezan con 10, 15, 17 o 20). Crea `feriados` (2026 y 2027), `complaint_counters` (correlativo por proveedor y año, reservado en la misma transacción), `complaints` y `correo_simulado`. Un disparador en `complaints` impide modificar la hoja salvo su única respuesta, y borrarla antes de `conservar_hasta`.

- `src/lib/dias-habiles.ts` calcula los días hábiles sobre fechas civiles de Lima: vencimiento a 15 días hábiles y días restantes (negativos si venció).
- `src/reclamaciones/libro.ts` valida y registra la hoja de forma idempotente (bloqueo consultivo por intento; el enlace privado es un HMAC del intento y de los datos, y en la base solo se guarda su huella). También lista con estados y alertas, responde una sola vez, depura lo vencido y lee la bandeja simulada. `src/reclamaciones/plataforma.ts` toma la identidad de AYP de variables de entorno.
- API: `GET/POST /api/v1/reclamaciones` (proveedores y registro, límite de 10 hojas cada 10 minutos por conexión), `GET /api/v1/reclamaciones/hoja/<token>`, `GET reclamaciones` y `POST reclamaciones/<número>/respuesta` en gestión y en administración, y `GET correos` en administración.
- Páginas: `/libro-de-reclamaciones` (formulario), `/libro-de-reclamaciones/hoja/<token>` (vista imprimible, con estilos de impresión), `/terminos`, `/privacidad` y `/tratamiento-de-datos` (`src/webs/legal.tsx`). El pie (`src/webs/identidad.tsx`) enlaza todas. `src/webs/marco.tsx` permite usar el marco público desde páginas del servidor.
- `src/reclamaciones/bandeja.tsx` es la bandeja compartida del panel del comercio y de `/admin`. `src/app/admin/panel-admin.tsx` añade «Reclamaciones» y «Correo simulado», además de razón social y RUC en el alta.
- `scripts/depurar-reclamaciones.mjs` (`pnpm run reclamaciones:depurar`). Los comercios de ensayo traen razón social y RUC ficticios.

Fuera de alcance: envío real de correos, firma o sello de tiempo de las hojas y reporte a INDECOPI. [Especificación](spec.md) · [Escenarios](aceptacion.md)
