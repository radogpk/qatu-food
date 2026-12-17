import { NextResponse } from "next/server";
import { ErrorGestion } from "../../../../../../gestion/sesion";
import { getPool } from "../../../../../../lib/db";
import { hojaPorToken } from "../../../../../../reclamaciones/libro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_: Request, contexto: { params: Promise<{ token: string }> }) {
  const cabeceras = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
  try {
    return NextResponse.json(await hojaPorToken(getPool(), (await contexto.params).token), { headers: cabeceras });
  } catch (error) {
    const status = error instanceof ErrorGestion ? error.status : 503;
    return NextResponse.json({ error: error instanceof ErrorGestion ? error.message : "No se pudo consultar la hoja." }, { status, headers: cabeceras });
  }
}
