# Proveedores externos de Qatu Food

Todos los adaptadores reales viven en [`src/proveedores/adaptadores-reales.ts`](../../src/proveedores/adaptadores-reales.ts) y permanecen **apagados por defecto** (`QATU_PROVEEDORES_REALES_ACTIVOS=0`). En local se prueban únicamente contra simuladores HTTP en `127.0.0.1`.

| Capacidad | Variable selectora | Variables requeridas al activar | Qué se necesita contratar / configurar |
| --- | --- | --- | --- |
| SMS / WhatsApp (códigos OTP) | `QATU_PROVEEDOR_SMS` | `QATU_SMS_URL`, `QATU_SMS_TOKEN` | Cuenta de proveedor (p. ej. Twilio, Infobip o WhatsApp Business Cloud API), remitente verificado y plantilla aprobada. |
| Correo transaccional | `QATU_PROVEEDOR_CORREO` | `QATU_CORREO_URL`, `QATU_CORREO_TOKEN` | Dominio propio con SPF, DKIM y DMARC configurados (p. ej. Resend, Postmark o Amazon SES). |
| Push móvil (FCM) | `QATU_PROVEEDOR_PUSH` | `QATU_FCM_URL`, `QATU_FCM_TOKEN` | Proyecto Firebase, credenciales de cuenta de servicio y `google-services.json` en `movil/android/app/`. |
| Pasarela de pagos | `QATU_PROVEEDOR_PAGOS` | `QATU_PASARELA_URL`, `QATU_PASARELA_SECRETO` | Afiliación comercial (Culqi, Niubiz, Izipay o Mercado Pago), llaves de producción y webhook HTTPS firmado. |
| Comprobantes (OSE / PSE) | `QATU_PROVEEDOR_COMPROBANTES` | `QATU_OSE_URL`, `QATU_OSE_TOKEN` | Certificado digital / clave SOL secundaria y contrato con OSE o PSE autorizado por SUNAT. |
