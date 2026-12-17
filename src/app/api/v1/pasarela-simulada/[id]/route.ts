import { type NextRequest, NextResponse } from "next/server";
import { ErrorGestion } from "../../../../../gestion/sesion";
import { decidirSimulado } from "../../../../../proveedores/pasarela";
import { pasarelaSimuladaPermitida } from "../../../../../proveedores/proveedores";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 024 · Botones de la pasarela simulada (formulario de /pasarela-simulada/<id>). Vuelve al panel con el resultado.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Dirección relativa: vuelve al mismo host que pidió el usuario (127.0.0.1 o la IP de la red local), con su sesión.
  const volver = (resultado: string) => new NextResponse(null, { status: 303, headers: { Location: `/gestion?vista=plan&pago=${encodeURIComponent(resultado)}` } });
  try {
    if (!pasarelaSimuladaPermitida()) return new NextResponse("No disponible.", { status: 404 });
    const origen = request.headers.get("origin");
    if (origen && origen !== request.nextUrl.origin && origen !== request.nextUrl.protocol + "//" + request.headers.get("host"))
      throw new ErrorGestion(403, "Origen no permitido.");
    const decision = (await request.formData().catch(() => null))?.get("decision");
    const r = await decidirSimulado(id, decision);
    return volver(r.estado);
  } catch (error) {
    if (error instanceof ErrorGestion && error.codigo === "INTENCION_VENCIDA") return volver("vencida");
    if (error instanceof ErrorGestion) return new NextResponse(error.message, { status: error.status });
    console.error("Pasarela simulada", error instanceof Error ? error.name : "error");
    return volver("error");
  }
}
