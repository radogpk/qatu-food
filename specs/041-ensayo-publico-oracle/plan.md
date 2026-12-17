# Plan 041 · Ensayo público en Oracle Cloud Always Free

## Diseño técnico

1. **Preparación local (sin tocar nada remoto):**
   - Añadir la regla de migraciones compatibles en `AGENTS.md`.
   - Añadir `analizarSqlMigracion` y `verificarMigracionesNuevas` en `scripts/desplegar.mjs` para inspeccionar migraciones pendientes antes de `migrate()` y emitir aviso si detecta `DROP`, `RENAME` o `ALTER ... TYPE`.
   - Crear `scripts/traer-respaldos-oracle.ps1` para copiar respaldos cifrados por `scp` a `.ayp-local/respaldos-oracle/` y verificar `.sha256`.
   - Crear `scripts/vigilar-oracle.mjs` para consultar `/api/v1/salud/lista` y validar certificado TLS (días restantes >= 14), registrando en `.ayp-local/vigilancia-oracle.log` con aviso local en Windows.
   - Cubrir con `tests/integration/piloto-041.test.mjs` y pasar `pnpm test` completo en local.
2. **Despliegue remoto (pendiente de IP, llave SSH, subdominio y datos legales de Luis):**
   - Endurecer VM Oracle ARM64, instalar Docker Engine y copiar código sin secretos ni `.ayp-local`.
   - Configurar `.env.produccion` y `Caddyfile.produccion` en `/opt/qatu`, validar con `comprobar-publicacion.mjs --consultar-base`, desplegar con `desplegar.mjs`, preparar base y pausar en `crear-admin.mjs` para que Luis escanee el QR 2FA.
   - Sembrar ensayo público, ejecutar `ensayo-docker.mjs --conservar`, configurar respaldo cifrado + `traer-respaldos-oracle.ps1` + `vigilar-oracle.mjs`, firmar APK de ensayo, correr pruebas de campo (10 compras, puertos, TLS) y limpiar con `cerrar-ensayo-publico.mjs`.
