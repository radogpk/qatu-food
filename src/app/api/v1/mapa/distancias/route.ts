import type { NextRequest } from "next/server";
import { respond } from "../../../../../compra-servidor/http";
import { object, PurchaseError } from "../../../../../compra-servidor/validacion";
import { leerPunto } from "../../../../../despacho/distancia";
import { excedeLimite } from "../../../../../lib/limite";
import { calcularRuta } from "../../../../../mapa/rutas";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return respond(async () => {
    if (await excedeLimite(request, "mapa-distancias", 20, 60_000)) {
      throw new PurchaseError(429, "LIMITE_EXCEDIDO", "Demasiadas consultas de distancias. Espera un minuto.");
    }
    const datos = object(await request.json().catch(() => null));
    const origen = leerPunto(datos.origen);
    if (!origen) throw new PurchaseError(400, "UBICACION_REQUERIDA", "Indica el punto de origen.");
    if (!Array.isArray(datos.destinos) || datos.destinos.length > 25) {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "Envía hasta 25 destinos.");
    }
    const resultados: Record<string, { distanciaM: number; duracionMin: number }> = {};
    for (const item of datos.destinos) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.id !== "string" || !obj.id) continue;
      const p = leerPunto({ lat: obj.lat, lng: obj.lng });
      if (!p) continue;
      const r = calcularRuta(origen, p);
      resultados[obj.id] = { distanciaM: r.distanciaM, duracionMin: r.duracionMin };
    }
    return { resultados };
  });
}
