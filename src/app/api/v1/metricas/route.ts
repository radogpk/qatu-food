import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { getPool } from "../../../../lib/db";
import { env } from "../../../../lib/entorno";
import { exportarPrometheus } from "../../../../lib/metricas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function tokenValido(request: NextRequest): boolean {
  const esperado = env("METRICAS_TOKEN") || "";
  if (!esperado) return false;
  const auth = request.headers.get("authorization") ?? "";
  const recibido = auth.startsWith("Bearer ") ? auth.slice(7).trim() : (request.headers.get("x-metricas-token") ?? "").trim();
  if (!recibido) return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  if (!tokenValido(request)) {
    return Response.json({ error: "Token de métricas requerido." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const texto = await exportarPrometheus(getPool());
  return new Response(texto, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
