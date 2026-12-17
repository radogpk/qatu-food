import type { NextRequest } from "next/server";
import { respond } from "../../../../../compra-servidor/http";
import { object, PurchaseError } from "../../../../../compra-servidor/validacion";
import { leerPunto } from "../../../../../despacho/distancia";
import { excedeLimite } from "../../../../../lib/limite";
import { calcularRuta } from "../../../../../mapa/rutas";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return respond(async () => {
    if (await excedeLimite(request, "mapa-ruta", 60, 60_000)) {
      throw new PurchaseError(429, "LIMITE_EXCEDIDO", "Demasiadas consultas de ruta. Espera un minuto.");
    }
    const datos = object(await request.json().catch(() => null));
    const origen = leerPunto(datos.origen);
    const destino = leerPunto(datos.destino);
    if (!origen || !destino) throw new PurchaseError(400, "UBICACION_REQUERIDA", "Indica origen y destino válidos.");
    return calcularRuta(origen, destino);
  });
}
