# Guía de despliegue en VPS (Ubuntu 24.04)

Esta guía resume los pasos para desplegar Qatu Food en un VPS Linux Ubuntu 24.04 usando Docker, Caddy (HTTPS automático), 2 instancias de la aplicación y PostgreSQL 17.

1. **Cortafuegos y actualizaciones del sistema**
   - Habilitar `ufw`: permitir únicamente `22/tcp` (SSH con llave), `80/tcp` y `443/tcp`.
   - Activar `unattended-upgrades` para parches de seguridad del sistema operativo.
2. **Docker, PostgreSQL con TLS y plantilla de piloto mínimo**
   - Instalar Docker Engine y `docker compose` oficial.
   - Copiar `.env.produccion.plantilla` a `.env.produccion`, completar secretos distintos (`QATU_PASARELA_SECRETO`, `QATU_CLAVE_DOCUMENTOS`, `QATU_METRICAS_TOKEN`), `QATU_PROXIES_CONFIABLES=1`, `QATU_DB_POOL_MAX=20` (`instancias × pool + 10 ≤ max_connections − 10`), los modos del piloto mínimo (`QATU_PROVEEDOR_PAGOS=ninguno`, `QATU_PROVEEDOR_COMPROBANTES=manual`, `QATU_PROVEEDOR_PUSH=ninguno`, `QATU_INGRESO_COMPRADOR=apagado`), `QATU_DOMINIO` y datos legales reales.
   - PostgreSQL del compose genera automáticamente su certificado TLS en el volumen `pgtls_ensayo`, arranca con `ssl=on` sin publicar puertos hacia el host, y las instancias se conectan con `?sslmode=require`.
   - Ejecutar `node scripts/comprobar-publicacion.mjs --env .env.produccion` hasta obtener `Lista`.
   - Levantar el stack inicial con `docker compose -f docker-compose.ensayo.yml --env-file .env.produccion up -d --build` (solo Caddy expone `80` y `443`; `app1` y `app2` no publican puertos directos; para depuración local existe `docker-compose.depurar.yml`).
3. **Despliegue sin cortes y rollback (`scripts/desplegar.mjs`)**
   - Para actualizar el VPS sin cortar pedidos en curso: `node scripts/desplegar.mjs -f docker-compose.ensayo.yml`.
   - El script construye la imagen nueva, corre migraciones compatibles antes de rotar, reemplaza `app1` (que responde `503` en `/api/v1/salud` al recibir `SIGTERM` y drena durante `QATU_DRENAJE_MS` antes de cerrar) y espera hasta 60 s a que quede sana; luego repite con `app2`. Si una instancia falla la comprobación de salud, revierte automáticamente a la imagen anterior.
3. **Caddy (proxy inverso con HTTPS automático)**
   - En producción usar `Caddyfile.produccion` (`{$QATU_DOMINIO}` con TLS automático Let's Encrypt, HSTS y `reverse_proxy app1:3000 app2:3000` con `health_uri /api/v1/salud`). En ensayo local se usa `Caddyfile.ensayo-https` (`https://qatu.localhost` con `tls internal`).
   - Caddy termina TLS y reenvía `X-Forwarded-For` y `X-Forwarded-Proto: https` a las 2 instancias.
4. **Ensayo reproducible antes de abrir al público**
   - En el VPS ejecutar `node scripts/ensayo-docker.mjs --env .env.produccion --conservar`: verifica `/api/v1/salud` y `/api/v1/salud/lista`, ejecuta la prueba de humo de solo lectura (cabeceras HSTS/CSP/`nosniff`, `/prueba-error` 404, `/api/v1/metricas` 401, puertos `3001`/`3002` cerrados) y verifica el respaldo con `pg_dump`, **sin crear pedidos, comercios ni repartidores de prueba ni ejecutar carga ni `down -v`**.
   - En ensayos locales completos (sin `--conservar`) el script levanta el stack, ejecuta `preparar-produccion.mjs --base-remota`, crea el admin de ensayo, corre `humo.test.mjs` completo, carga con `ensayar-carga.mjs` vía `Caddyfile.carga`, resistencia, verificación normal de `X-Forwarded-For`, respaldo/restauración y limpia con `docker compose down -v`. Guarda el informe JSON en `.ayp-local/ensayo-docker/`.
5. **Rotación de clave de documentos y respaldos**
   - Para rotar `QATU_CLAVE_DOCUMENTOS` sin perder legibilidad de documentos ni secretos TOTP: `node scripts/rotar-clave-documentos.mjs --nueva <CLAVE_NUEVA>`.
   - Programar `node --env-file=.env.produccion scripts/respaldo-programado.mjs` diariamente a las 03:00 (retención 7/4/3) y `--semanal --restaurar-semanal` los domingos.
   - Sincronizar `.ayp-local/respaldos-programados/` cifrado hacia almacenamiento externo (S3/Backblaze B2/otro equipo).
6. **Firma del APK sin Play Store (`scripts/firmar-apk.ps1`)**
   - Guardar el keystore definitivo fuera del repositorio y nunca versionar claves ni `movil/android/key.properties`.
   - Ejecutar en PowerShell: `pwsh -NoProfile -File ./scripts/firmar-apk.ps1 -ApiUrl https://tudominio.pe -KeystorePath C:\ruta\segura\qatu.jks -KeyAlias qatu` (pide las claves sin mostrarlas, compila `flutter build apk --release` y elimina `key.properties` al terminar).
