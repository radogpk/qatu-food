# Criterios de aceptación · 037 Correcciones y ensayo Docker

## AC-01 · 2FA obligatorio, en dos pasos y sin repetición
Un Admin sin 2FA confirmado recibe `403 CONFIGURA_2FA` fuera de configurar/confirmar/salir; el secreto no confirmado no sirve para entrar; reiniciar 2FA solo con cookie da `403`; un código TOTP no sirve dos veces (`last_step`). FR-01.

## AC-02 · Códigos de recuperación atómicos bajo concurrencia
Dos peticiones simultáneas con el mismo código de recuperación de 10 caracteres base32 (HMAC-SHA256) dejan entrar exactamente a una (20 de 20 repeticiones). FR-01.

## AC-03 · Repartidores nuevos pendientes y juego completo
Un repartidor nuevo nace `pendiente` y `training_completed=false` y no recibe ofertas; aprobar con documentos incompletos responde `409 DOCUMENTOS_INCOMPLETOS`. FR-02.

## AC-04 · Borrado programado de documentos a 30 días
El trabajo `depurar_documentos` del barrido periódico borra documentos rechazados con `delete_after <= now()` y marca documentos de repartidores dados de baja. FR-02.

## AC-05 · Clave de documentos obligatoria, rotación y auditoría
Sin `QATU_CLAVE_DOCUMENTOS` en producción falla cifrado/descifrado y `comprobar-publicacion.mjs` bloquea; `rotar-clave-documentos.mjs` re-cifra `key_version`; cada lectura de documento queda en `admin_audit`. FR-03.

## AC-06 · Aceptación legal ligada a sesión y exigida
Compra (`409 ACEPTAR_TERMINOS`), repartidor (sin ofertas) y comercio (bloqueo de publicar cambios) exigen aceptar la `VERSION_LEGAL` vigente; `POST /api/v1/legales` y `GET` exigen sesión y no permiten registrar ni consultar terceros. FR-04.

## AC-07 · Límite por fallos por usuario y ajuste 010 T003
Tras 10 fallos (5 en Admin) el usuario queda bloqueado con `429` aunque cambie de IP y use clave correcta; un ingreso correcto reinicia el contador; `010 T003` ajustado según A5. FR-05.

## AC-08 · `preparar-produccion.mjs` estricto
Se niega a correr con repartidores demo, logins de semilla, cualquier Admin existente, códigos pendientes, `QATU_DEMO=1`, `QATU_PRUEBAS_URL` o `QATU_RELOJ_PRUEBA`. FR-05.

## AC-09 · Compose sin puertos de app y decisiones con fuentes
`docker-compose.ensayo.yml` no publica puertos de `app1`/`app2`; `decisiones-pendientes.md` recomienda proveedores con región en Sudamérica y enlaza fuentes públicas. FR-05.

## AC-10 · Ensayo Docker con 2 instancias, Postgres y Caddy HTTPS
`docker-compose.ensayo.yml` levanta 2 instancias, PostgreSQL 17 y Caddy en `https://qatu.localhost` y pasa `tests/despliegue/humo.test.mjs` (o queda anotado el bloqueo si Docker requiere reinicio/BIOS). FR-05.

## AC-11 · Resistencia y respaldo en contenedor
La caída de `app1` en carga no duplica ni pierde pedidos; `restart postgres` recupera `/api/v1/salud/lista`; `SIGTERM` sale ordenado; el respaldo se restaura en base nueva. FR-05.

## AC-12 · Guía `despliegue-vps.md` comprobada y Flutter `ACEPTAR_TERMINOS`
`despliegue-vps.md` documenta comandos comprobados; `flutter analyze --no-pub` y `flutter test --no-pub` en verde manejando `ACEPTAR_TERMINOS` en repartidor. FR-05.
