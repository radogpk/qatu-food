import { ErrorGestion } from "../gestion/sesion.ts";
import { env } from "../lib/entorno.ts";

/**
 * 036 · Adaptadores reales para proveedores externos.
 * Apagados por defecto: requieren QATU_PROVEEDORES_REALES_ACTIVOS=1 y sus variables específicas.
 * En pruebas locales apuntan únicamente a simuladores HTTP en loopback (127.0.0.1).
 */
function exigirAdaptadorActivo(nombre: string, varUrl: string, varToken?: string): { url: string; token: string } {
  if (env("PROVEEDORES_REALES_ACTIVOS") !== "1") {
    throw new ErrorGestion(503, `El adaptador real de ${nombre} está apagado por defecto.`, "ADAPTADOR_APAGADO");
  }
  const url = (env(varUrl) ?? "").trim();
  const token = varToken ? (env(varToken) ?? "").trim() : "";
  if (!url || (varToken && !token)) {
    throw new ErrorGestion(503, `Faltan credenciales locales o reales para ${nombre}.`, "ADAPTADOR_SIN_CONFIG");
  }
  return { url, token };
}

async function postJson(url: string, token: string, cuerpo: Record<string, unknown>) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(8_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ErrorGestion(502, `El proveedor respondió HTTP ${res.status}.`, "PROVEEDOR_ERROR");
  }
  return data as Record<string, unknown>;
}

export async function enviarSmsWhatsAppReal(params: { telefono: string; mensaje: string }) {
  const { url, token } = exigirAdaptadorActivo("SMS/WhatsApp", "SMS_URL", "SMS_TOKEN");
  return postJson(url, token, { to: params.telefono, body: params.mensaje });
}

export async function enviarCorreoReal(params: { para: string; asunto: string; texto: string }) {
  const { url, token } = exigirAdaptadorActivo("correo", "CORREO_URL", "CORREO_TOKEN");
  return postJson(url, token, { to: params.para, subject: params.asunto, text: params.texto });
}

export async function enviarPushFcmReal(params: { tokenDispositivo: string; titulo: string; cuerpo: string; ruta?: string }) {
  const { url, token } = exigirAdaptadorActivo("push FCM", "FCM_URL", "FCM_TOKEN");
  return postJson(url, token, {
    message: {
      token: params.tokenDispositivo,
      notification: { title: params.titulo, body: params.cuerpo },
      data: { url: params.ruta ?? "/" },
    },
  });
}

export async function crearIntencionPagoReal(params: { referencia: string; importeCentimos: number; moneda?: string }) {
  const { url, token } = exigirAdaptadorActivo("pasarela de pagos", "PASARELA_URL", "PASARELA_SECRETO");
  return postJson(url, token, {
    reference: params.referencia,
    amount_cents: params.importeCentimos,
    currency: params.moneda ?? "PEN",
  });
}

export async function emitirComprobanteOseReal(params: {
  serie: string;
  numero: number;
  tipo: string;
  importeCentimos: number;
  documentoCliente: string | null;
  nombreCliente: string;
}) {
  const { url, token } = exigirAdaptadorActivo("comprobantes OSE/PSE", "OSE_URL", "OSE_TOKEN");
  return postJson(url, token, params);
}
