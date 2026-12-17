import { NextResponse, type NextRequest } from "next/server";
import { getPool } from "../../../../lib/db";
import { ErrorGestion, personalActual } from "../../../../gestion/sesion";
import { diaEnLima, importes, totalesPorMedio } from "../../../../liquidaciones/modelo";
import { consultar, registrar } from "../../../../liquidaciones/periodo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(valor: unknown, status = 200) {
  return NextResponse.json(valor, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function atender(request: NextRequest) {
  try {
    const personal = await personalActual(request);
    const sede = request.nextUrl.searchParams.get("sede");
    if (sede !== null && sede !== personal.sede) throw new ErrorGestion(403, "La sede no está asignada a tu cuenta.");
    if (request.method === "GET") {
      const dia = request.nextUrl.searchParams.get("dia") ?? diaEnLima(new Date());
      const periodo = await consultar(getPool(), personal, dia);
      const id = request.nextUrl.searchParams.get("corte");
      if (!id) return json(periodo);
      const corte = periodo.cortes.find(c => c.id === id);
      if (!corte) throw new ErrorGestion(404, "No se encontró la constancia para este periodo.");
      const constancia = { version: 1, moneda: "PEN", unidad: "centimos", entorno: "ensayo local", dia,
        sede: periodo.sede, ...corte, totales: importes(corte.lineas), totalesPorMedio: totalesPorMedio(corte.lineas) };
      return new NextResponse(JSON.stringify(constancia, null, 2), { headers: {
        "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="liquidacion-' + dia + '-' + corte.numero + '.json"',
      } });
    }
    const origen = request.headers.get("origin");
    if (origen && origen !== request.nextUrl.origin && origen !== request.nextUrl.protocol + "//" + request.headers.get("host"))
      throw new ErrorGestion(403, "Realiza esta acción desde gestión.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ErrorGestion(415, "Envía los datos como JSON.");
    const datos: unknown = await request.json().catch(() => null);
    if (datos === null || Array.isArray(datos) || typeof datos !== "object") throw new ErrorGestion(400, "Datos de liquidación inválidos.");
    return json(await registrar(getPool(), personal, datos as Record<string, unknown>));
  } catch (error) {
    if (error instanceof ErrorGestion) return json({ error: error.message }, error.status);
    console.error("Liquidaciones no disponibles", error instanceof Error ? error.name : "error");
    return json({ error: "No se pudo consultar la liquidación. Reintenta la operación." }, 503);
  }
}

export { atender as GET, atender as POST };
