# Aceptación de la preparación de la publicación

## AC-01 · Cabeceras

FR-01. La portada, una página de comercio, `/gestion` y una respuesta de la API llevan las cuatro cabeceras y no llevan `X-Powered-By`. La pasarela simulada sigue funcionando con su formulario y el resto de la suite pasa sin cambios.

## AC-02 · Comprobación de configuración

FR-02. Con `.env.example`, la comprobación responde «No lista», sale con código 1 y nombra al menos: base de datos local, proveedores simulados y dirección pública ausente. Con una configuración de producción completa y ficticia (base remota con TLS, proveedores reales, secreto largo, HTTPS, identidad legal) solo quedan los bloqueos de proveedores sin implementar, porque hoy no existe ninguno real; si estuvieran implementados, la misma configuración estaría «Lista». Con `AYP_PASARELA_SIMULADA=1`, un secreto corto, HTTP o los límites desactivados vuelve a «No lista». La salida nunca contiene la clave de la base de datos ni el secreto.

## AC-03 · APK de prueba

FR-03. `flutter build apk --debug` produce la APK; `aapt`/manifiesto confirman `pe.ayp.ayp_compras`, versión `0.1.0` (1), nombre «AYP» y, como único permiso declarado por AYP, `INTERNET`. La huella SHA-256 queda registrada. `flutter build apk --release` sin `key.properties` se detiene con el mensaje de llave ausente y no produce APK.

## AC-04 · Lista de publicación

FR-04. La lista existe, separa responsables y remite a las actas; `verificar.ps1` no encuentra enlaces rotos.
