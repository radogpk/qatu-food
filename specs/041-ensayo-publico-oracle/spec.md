# Especificación 041 · Ensayo público en Oracle Cloud Always Free

## Requisitos funcionales

- **FR-01 (Regla de migraciones compatibles):** Toda migración SQL debe ser compatible con la versión anterior (`ADD COLUMN ... DEFAULT`, tablas nuevas o `CREATE INDEX CONCURRENTLY`), documentada en `AGENTS.md` y verificada con advertencia en `scripts/desplegar.mjs` (`DROP`, `RENAME`, `ALTER ... TYPE`).
- **FR-02 (VM endurecida en Oracle Cloud ARM64):** Ubuntu 24.04 aarch64 actualizado, `unattended-upgrades`, SSH solo con llave, `fail2ban`, `America/Lima`, swap de 2 GB, `iptables` persistente con 22 (solo IP de Luis), 80 y 443, Docker oficial con rotación de logs y usuario sin `sudo`.
- **FR-03 (Publicación en subdominio con ensayo público):** `/opt/qatu/.env.produccion` generado en la VM (datos legales y secretos solo allí), `Caddyfile.produccion` sin `trusted_proxies`, `comprobar-publicacion.mjs --env .env.produccion --consultar-base`, `desplegar.mjs`, `preparar-produccion.mjs`, `crear-admin.mjs` interactivo por Luis, `sembrar-ensayo-publico.mjs` y `ensayo-docker.mjs --conservar`.
- **FR-04 (Respaldos cifrados y traslado local):** Respaldo diario a las 03:00 hora de Lima cifrado con llave pública en VM y copia diaria a la PC mediante `scripts/traer-respaldos-oracle.ps1`, con restauración ensayada en local.
- **FR-05 (Monitoreo gratuito desde la PC):** `scripts/vigilar-oracle.mjs` consultando `/api/v1/salud/lista` y el vencimiento del certificado TLS cada 15 min, con alerta local en Windows.
- **FR-06 (Pruebas en sitio público y cierre de datos de prueba):** Flujo completo web y APK (`firmar-apk.ps1`), medición de 10 compras, revisión TLS, verificación de puertos y cierre de pedidos de ensayo con `cerrar-ensayo-publico.mjs`.

## Criterios de aceptación

- **AC-01:** `https://ensayo.<dominio>` responde con certificado válido, franja de ensayo y compra bloqueada sin código.
- **AC-02:** `comprobar-publicacion.mjs` sin bloqueos fuera de los justificados por `QATU_ENSAYO_PUBLICO=1`.
- **AC-03:** Admin entra con 2FA escaneado solo por Luis.
- **AC-04:** Compra, oferta, entrega, soporte y cancelación funcionan en web y APK.
- **AC-05:** Solo 80/443 públicos y 22 desde la IP de Luis; SSH por contraseña rechazado.
- **AC-06:** Respaldo diario cifrado copiado a `.ayp-local/respaldos-oracle/` y restaurado en local con conteos iguales.
- **AC-07:** Monitoreo `vigilar-oracle.mjs` operativo.
- **AC-08:** 0 secretos y 0 datos legales reales en el repositorio, `planes/` o informes.
- **AC-09:** Regla de migraciones compatibles en `AGENTS.md` y aviso en `scripts/desplegar.mjs`.
- **AC-10:** `sdd/operacion/despliegue-oracle.md` actualizado con comandos, tiempos y nota de Pay As You Go.
