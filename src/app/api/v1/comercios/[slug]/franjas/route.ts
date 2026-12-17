import { obtenerComercio } from "../../../../../../catalogo/catalogo";
import { getPool } from "../../../../../../lib/db";
import { calcularRuta } from "../../../../../../mapa/rutas";
import { calcularPreparacionMin, calcularRangoEta, listarFranjasProgramadas } from "../../../../../../tiempos/calculos";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const sp = new URL(request.url).searchParams;
  const sede = sp.get("sede") ?? undefined;
  let rutaMin = Math.max(0, Math.min(60, Number(sp.get("rutaMin") ?? 10) || 10));
  const rawLat = sp.get("destinoLat");
  const rawLng = sp.get("destinoLng");
  const destLat = rawLat !== null && rawLat !== "" ? Number(rawLat) : NaN;
  const destLng = rawLng !== null && rawLng !== "" ? Number(rawLng) : NaN;
  const carta = await obtenerComercio(slug, sede);
  if (!carta) return Response.json({ error: "Esta carta no está publicada." }, { status: 404 });

  const pool = getPool();
  const { rows: [b] } = await pool.query<{
    lat: number | null; lng: number | null;
    prepMinutes: number; busyExtra: number; autoBusyExtra: number; paused: boolean; pausedUntil: string | null; pauseReason: string;
  }>(
    `SELECT b.lat::float8 AS lat, b.lng::float8 AS lng, m.prep_minutes AS "prepMinutes", b.busy_extra_minutes AS "busyExtra", b.auto_busy_extra_minutes AS "autoBusyExtra",
            b.orders_paused AS paused, b.paused_until AS "pausedUntil", coalesce(b.pause_reason, '') AS "pauseReason"
       FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.id=$1`,
    [carta.comercio.branchId],
  );
  if (Number.isFinite(destLat) && Number.isFinite(destLng) && b?.lat != null && b?.lng != null) {
    rutaMin = calcularRuta({ lat: b.lat, lng: b.lng }, { lat: destLat, lng: destLng }).duracionMin;
  }
  const prepMin = calcularPreparacionMin({
    basePrepMin: b?.prepMinutes ?? 20,
    busyExtraMin: b?.busyExtra ?? 0,
    autoBusyExtraMin: b?.autoBusyExtra ?? 0,
  });
  const rango = calcularRangoEta({ prepMin, rutaLocalClienteMin: rutaMin });
  const { slotCapacity, franjas } = await listarFranjasProgramadas(pool, carta.comercio.branchId, prepMin, rutaMin);
  return Response.json(
    {
      branchId: carta.comercio.branchId,
      prepMin,
      etaRango: rango.rangoTexto,
      altaDemanda: ((b?.busyExtra ?? 0) + (b?.autoBusyExtra ?? 0)) > 0,
      paused: Boolean(b?.paused),
      pausedUntil: b?.pausedUntil ?? null,
      pauseReason: b?.pauseReason ?? "",
      slotCapacity,
      franjas,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
