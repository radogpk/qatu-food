# Plan técnico 039

1. **A1:** Leer `tests/e2e/piloto-037.test.mjs` (helper 2FA admin) y `tests/e2e/repartidores.test.mjs` para añadir el flujo de bloqueo previo sin requisitos + subida de 5 docs WebP/PNG en UI + aprobación/capacitación en Admin con 2FA + aceptación de `terminos-repartidores` en UI, sin tocar las aserciones de oferta/temporizador/contacto/"Sin repartidor".
2. **A2:**
   - `Caddyfile.carga`: igual que `Caddyfile.ensayo-https` con bloque global `servers { trusted_proxies static private_ranges }`.
   - `docker-compose.carga.yml`: superpone `Caddyfile.carga` y `QATU_PROXIES_CONFIABLES=2` en `app1` y `app2`.
   - `scripts/ensayar-carga.mjs`: añadir flags `--base-url` y `--ip-por-comprador` para correr las 50 compras y demás escenarios contra Caddy HTTPS usando `198.18.0.x` por comprador cuando se indique `--base-url`.
   - `scripts/ensayo-docker.mjs`: usar `docker-compose.carga.yml` para `ensayar-carga.mjs` y resistencia (50 compras con 1 reintento idempotente ante 502/503/red al detener `app1`), luego volver a `docker-compose.ensayo.yml` normal y verificar rechazo `429` con `X-Forwarded-For` falsificado.
   - `scripts/comprobar-publicacion.mjs` y `tests/integration/publicacion.test.mjs`: validar `QATU_PROXIES_CONFIABLES > 1` con `QATU_PROXIES_CONFIABLES_MOTIVO` y ausencia de `trusted_proxies` en `Caddyfile.produccion` / `Caddyfile.ensayo-https`.
3. **A3:**
   - `scripts/ensayo-docker.mjs`: copiar `/data/caddy/pki/authorities/local/root.crt` cuando `baseUrl` sea `https://localhost...`, pasar `NODE_EXTRA_CA_CERTS` a subprocesos y `fetch` con `undici` o `execFileSync` (o lanzar el propio script/subproceso con `NODE_EXTRA_CA_CERTS`), y abortar si `NODE_TLS_REJECT_UNAUTHORIZED=0` en URLs distintas de `localhost`.
   - `--conservar`: modo lectura en `ensayo-docker.mjs` y `tests/despliegue/humo.test.mjs` (`QATU_HUMO_SOLO_LECTURA=1`), sin crear datos ni carga. Actualizar `sdd/operacion/despliegue-vps.md`.
4. **Cierre:** `typecheck`, `ensayo-docker.mjs`, `test:carga` local/Caddy, respaldos, `comprobar-publicacion.mjs`, `flutter`, `pnpm test` completo tras el último cambio, cerrar `T004` de 038, acta, `ESTADO_DEL_PROYECTO.md`, `actualizar-estado.ps1`, `verificar.ps1` y `planes/039-resultado.md`.
