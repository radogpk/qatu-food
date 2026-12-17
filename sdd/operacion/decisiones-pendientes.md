# Decisiones pendientes para el fundador

Actualizado el 16 de diciembre de 2026 (fase 040 · piloto mínimo).

---

## Para abrir el piloto (15 a 25 comercios en Huamanga)

| Decisión | Opción recomendada | Costo estimado (fuente y fecha) | Qué se activa al resolverla |
| --- | --- | --- | --- |
| **1. Datos legales (RUC, razón social, domicilio)** | Persona natural con negocio o SAC en SUNAT (`QATU_RUC`, `QATU_RAZON_SOCIAL`, `QATU_DOMICILIO`). | Trámite RUC gratuito en SUNAT (16 dic 2026). | Desbloquea `comprobar-publicacion.mjs`, Libro de Reclamaciones y textos legales (`/legales`). |
| **2. VPS en Sudamérica y dominio `.pe` / `.com`** | VPS Ubuntu 24.04 (2 vCPU, 4 GB RAM, 40 GB SSD) en São Paulo / región cercana + dominio propio con DNS apuntando al VPS. | ~US\$ 12–24/mes VPS (Hetzner/DigitalOcean/AWS Lightsail, dic 2026) + S/ 110/año `.pe` o ~US\$ 12/año `.com`. | Caddy emite TLS automático y `QATU_URL_PUBLICA` pasa a HTTPS real. |
| **3. Correo de atención (`QATU_CORREO_ATENCION`)** | Buzón propio del dominio (ej. `contacto@tudominio.pe`) o reenvío gratuito del registrador. | S/ 0 con reenvío DNS o ~US\$ 6/mes Workspace (dic 2026). | Cumple derechos ARCO y hoja de reclamaciones. |
| **4. Fecha de inicio, zona y comercios amigos** | Zona piloto inicial en el centro de Huamanga (ya configurada en `/zona-piloto`) con 15–25 locales y 2–3 repartidores de confianza. | S/ 0 (acuerdo comercial directo). | Inicia operación controlada con efectivo, Yape y Plin directo al comercio. |
| **5. Keystore definitivo de Android** | Generar un keystore propio fuera del repositorio con `keytool` y respaldarlo en gestor seguro antes de compilar los APK para repartidores y comercios. | S/ 0. | Permite firmar actualizaciones de `app-release.apk` con `scripts/firmar-apk.ps1` sin perder compatibilidad. |

---

## Después del piloto (crecimiento y automatización)

| Decisión | Opción recomendada | Costo estimado (fuente y fecha) | Qué se activa al resolverla |
| --- | --- | --- | --- |
| **1. Pasarela de pagos en línea** | Culqi o Mercado Pago Perú para cobro de mensualidades y pagos con tarjeta (`QATU_PROVEEDOR_PAGOS`). | ~3.44 %–3.99 % + IGV por transacción (tarifario público Perú, dic 2026). | Activa cobro automático de mensualidades en `/gestion` y pago con tarjeta en checkout. |
| **2. Proveedor de comprobantes electrónicos (PSE/OSE)** | Nubefact o Facturalo Perú vía API (`QATU_PROVEEDOR_COMPROBANTES`). | Desde ~S/ 30–59/mes según volumen (dic 2026); mientras tanto `manual` usa SEE-SOL gratuito de SUNAT. | Emisión automática de facturas/boletas y notas de crédito sin captura manual en `/admin`. |
| **3. Push móvil nativo (Firebase Cloud Messaging)** | Proyecto Firebase gratuito (plan Spark) para notificaciones push en `QATU_PROVEEDOR_PUSH`. | S/ 0 (FCM gratuito en Firebase Spark, dic 2026). | Avisos de pedidos/ofertas incluso con la app en segundo plano. |
| **4. Proveedor de OTP (SMS / WhatsApp)** | WhatsApp Cloud API (Meta) o Twilio Verify para códigos de 6 dígitos (`QATU_INGRESO_COMPRADOR=activo`). | Meta WhatsApp ~US\$ 0.015–0.05 por conversación de autenticación en Perú (dic 2026). | Habilita ingreso de compradores, saldo Qatu, referidos e historial de pedidos. |
| **5. Cuenta de Google Play Store** | Cuenta de desarrollador Google Play (organización o personal) para publicar la app de compradores y repartidores. | US\$ 25 pago único (Google Play Console, dic 2026). | Distribución oficial sin instalación manual de `.apk`. |
| **6. Presupuesto mensual de marketing** | Definir tope mensual de promociones cofinanciadas y referidos en `/admin` Marketing. | Según presupuesto comercial del fundador. | Activa campañas de referidos y envíos gratis con corte automático al 100 %. |
