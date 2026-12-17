import { NextResponse, type NextRequest } from "next/server";
import { getPool } from "../../../../../lib/db";
import { obtenerOCrearDispositivo, ponerCookieDispositivo } from "../../../../../lib/dispositivo";
import { excedeLimite } from "../../../../../lib/limite";
import { listarBannersVigentes, listarColeccionesPortada } from "../../../../../marketing/banners";
import { registrarEventoMarketing, type EventoMedicion, type TipoEntidadMedicion } from "../../../../../marketing/medicion";
import { listarPromocionesVigentes } from "../../../../../marketing/promociones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const pool = getPool();
  const sp = request.nextUrl.searchParams;
  const vertical = sp.get("vertical");
  const zona = sp.get("zona");
  const [banners, colecciones, promociones] = await Promise.all([
    listarBannersVigentes(pool, { vertical, zona }),
    listarColeccionesPortada(pool),
    listarPromocionesVigentes(pool),
  ]);
  return NextResponse.json(
    { banners, colecciones, promociones },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const disp = obtenerOCrearDispositivo(request);
  if (await excedeLimite(request, "mkt-medicion", 120, 60_000)) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return NextResponse.json({ error: "Evento inválido." }, { status: 400 });
  }
  const tipo = ["banner", "coleccion", "promo", "envio_promo"].includes(String(body.tipo ?? ""))
    ? (String(body.tipo) as TipoEntidadMedicion)
    : "banner";
  const evento = body.evento === "toque" ? "toque" : "impresion";
  const branchId = typeof body.branchId === "string" ? body.branchId : "";
  await registrarEventoMarketing(getPool(), {
    tipo,
    id: body.id.trim().slice(0, 64),
    branchId,
    evento: evento as EventoMedicion,
  });
  const res = NextResponse.json({ ok: true });
  if (disp.esNuevo) ponerCookieDispositivo(res, request, disp.valorCookie);
  return res;
}
