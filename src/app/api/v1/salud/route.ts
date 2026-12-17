import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { estaApagando } from "../../../../lib/apagado";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Sonda de vida (/api/v1/salud): responde 200 sin consultar la base de datos, o 503 durante el apagado ordenado. */
export async function GET(request?: NextRequest) {
  const reqId = request?.headers.get("x-request-id") || randomUUID();
  const headers = { "Cache-Control": "no-store", "X-Request-Id": reqId };
  if (estaApagando()) {
    return Response.json({ estado: "apagando", ok: false }, { status: 503, headers });
  }
  return Response.json({ estado: "vivo", ok: true }, { headers });
}
