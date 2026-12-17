import { randomUUID } from "node:crypto";
import { conPeticionActiva } from "../lib/apagado";
import { getPool } from "../lib/db";
import { registrarPeticionMetrica } from "../lib/metricas";
import { registrarEvento } from "../lib/registro";
import { object, PurchaseError } from "./compras";

type Action = (pool: ReturnType<typeof getPool>, body: Record<string, unknown>) => Promise<unknown>;

export async function respond(operation: () => Promise<unknown>, ruta = "/api/v1") {
  const requestId = randomUUID();
  const inicio = performance.now();
  const headers = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Request-Id": requestId,
  };
  try {
    const data = await conPeticionActiva(operation, requestId);
    const ms = Math.round(performance.now() - inicio);
    registrarPeticionMetrica(ruta, 200, ms);
    return Response.json(data, { headers });
  } catch (error) {
    const ms = Math.round(performance.now() - inicio);
    if (error instanceof PurchaseError) {
      registrarPeticionMetrica(ruta, error.status, ms);
      return Response.json({ code: error.code, error: error.message, requestId, ...error.detail }, { status: error.status, headers });
    }
    registrarPeticionMetrica(ruta, 503, ms);
    registrarEvento("error", {
      requestId,
      ruta,
      estado: 503,
      ms,
      evento: "error_no_controlado",
      detalle: error instanceof Error ? error.name : "error",
    });
    return Response.json(
      { code: "NO_DISPONIBLE", error: "No se pudo completar la operación. Vuelve a intentarlo.", requestId },
      { status: 503, headers },
    );
  }
}

export function handleBody(action: Action) {
  return (request: Request) => respond(async () => {
    let input: unknown;
    try { input = await request.json(); }
    catch { throw new PurchaseError(400, "DATOS_INVALIDOS", "Se requiere un cuerpo JSON válido."); }
    return action(getPool(), object(input));
  }, new URL(request.url).pathname);
}
