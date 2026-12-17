import { clavesVapid, proveedorPush, suscripcionHabilitada } from "../../../../../avisos/push-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 030 · Clave pública VAPID (no es secreta): el navegador la usa para suscribirse a los avisos push.
export async function GET() {
  try {
    return Response.json({ clavePublica: clavesVapid().publica, proveedor: proveedorPush(), suscribible: suscripcionHabilitada() },
      { headers: { "Cache-Control": "public, max-age=300", "Referrer-Policy": "no-referrer" } });
  } catch {
    return Response.json({ error: "Los avisos no están disponibles." }, { status: 503 });
  }
}
