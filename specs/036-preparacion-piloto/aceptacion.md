# Criterios de aceptación · 036 Preparación del piloto

## AC-01 · A1 límites sin proxy y objetivos
Con 0 proxies y sin cabeceras, dos `qf_dev` distintos no se bloquean entre sí; un celular recibe `429` al 4.º código aunque cambie la IP; `comprobar-publicacion.mjs` bloquea `QATU_PROXIES_CONFIABLES=0` en producción. FR-01.

## AC-02 · A2 Next.js 16.5.1 y audit
`next` actualizado a `16.5.1` (mínimo `16.4.5`), toda la suite en verde y `pnpm audit --prod` sin avisos críticos ni altos. FR-01.

## AC-03 · A3 captura `035-error.png`
Captura `035-error.png` generada mediante ruta controlada solo activa con `QATU_PRUEBAS_URL`. FR-01.

## AC-04 · Zona piloto y lista de espera
Una dirección fuera del polígono de piloto no puede pedir y puede anotarse en la lista de espera. FR-02.

## AC-05 · Alta guiada de comercio e importador CSV
Una carta CSV de 40 platos con 3 filas erróneas se importa con vista previa, errores por fila y sin crear nada hasta confirmar. FR-03.

## AC-06 · Bloqueo de repartidor sin habilitar
Un repartidor sin documentos aprobados o sin capacitación completada no recibe ofertas. FR-04.

## AC-07 · Documentos cifrados y 403
Los documentos de repartidores devuelven `403` sin sesión de Admin y se almacenan cifrados en reposo. FR-04.

## AC-08 · Marcadores legales
`comprobar-publicacion.mjs` bloquea mientras existan marcadores legales (`[RAZÓN SOCIAL]`, `[RUC]`, `[DOMICILIO]`, `[CORREO]`) sin llenar. FR-05.

## AC-09 · `preparar-produccion.mjs`
`scripts/preparar-produccion.mjs` crea una base limpia y se niega a correr si encuentra datos de demo o `QATU_DEMO=1`. FR-05.

## AC-10 · 2FA TOTP Admin
Admin exige 2FA TOTP (RFC 6238) y los códigos de recuperación funcionan una sola vez. FR-05.

## AC-11 · Adaptadores reales apagados
Cada adaptador real en `src/proveedores/` pasa su prueba contra un simulador HTTP local y permanece apagado por defecto. FR-05.

## AC-12 · APK de prueba y guías
APK de prueba `--debug` generado (o motivo documentado si falta el SDK Android) y guías operativas completas. FR-05.
