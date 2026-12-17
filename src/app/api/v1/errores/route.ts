import type { NextRequest } from "next/server";
import { getPool } from "../../../../lib/db";
import { excedeLimite } from "../../../../lib/limite";
import { enmascararPii, registrarEvento } from "../../../../lib/registro";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (await excedeLimite(request, "client-errors", 30, 60_000)) {
    return Response.json({ ok: false, error: "Demasiados reportes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.mensaje !== "string" || !body.mensaje.trim()) {
    return Response.json({ error: "Mensaje requerido." }, { status: 400 });
  }
  const origen = body.origen === "flutter" ? "flutter" : "web";
  const ruta = enmascararPii(String(body.ruta ?? "").slice(0, 120));
  const mensaje = enmascararPii(body.mensaje.trim().slice(0, 400));
  const requestId = typeof body.requestId === "string" ? body.requestId.slice(0, 64) : null;

  await getPool().query(
    "INSERT INTO client_errors(source, route, message, request_id) VALUES($1,$2,$3,$4)",
    [origen, ruta, mensaje, requestId],
  ).catch(() => {});

  registrarEvento("warn", { requestId: requestId ?? "-", ruta, estado: 500, evento: `error_cliente_${origen}`, detalle: mensaje });
  return Response.json({ ok: true });
}
