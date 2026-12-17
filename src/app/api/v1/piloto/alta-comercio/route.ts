import type { NextRequest } from "next/server";
import { respond } from "../../../../../compra-servidor/http";
import { object, PurchaseError } from "../../../../../compra-servidor/validacion";
import { getPool } from "../../../../../lib/db";
import { excedeLimite } from "../../../../../lib/limite";
import {
  plantillaCartaCsv,
  previsualizarCartaBuffer,
  previsualizarCartaCsv,
  registrarAltaComercioGuiada,
  type PlatoImportado,
} from "../../../../../piloto/alta-comercio";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get("plantilla") === "csv") {
    return new Response(plantillaCartaCsv(), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="plantilla-carta-qatu.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  return Response.json({ ok: true, pasos: 5 });
}

export async function POST(request: NextRequest) {
  if (await excedeLimite(request, "piloto-alta-comercio", 30, 10 * 60_000)) {
    return Response.json({ error: "Demasiadas solicitudes. Espera unos minutos.", code: "LIMITE" }, { status: 429 });
  }
  const ct = request.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    const form = await request.formData();
    const archivo = form.get("archivo");
    if (!(archivo instanceof File)) {
      return Response.json({ error: "Adjunta un archivo CSV o XLSX.", code: "DATOS_INVALIDOS" }, { status: 400 });
    }
    const buf = Buffer.from(await archivo.arrayBuffer());
    return respond(async () => previsualizarCartaBuffer(archivo.name, buf));
  }

  const body = object(await request.json().catch(() => null));
  if (typeof body.previsualizarCsv === "string") {
    return respond(async () => previsualizarCartaCsv(String(body.previsualizarCsv)));
  }

  return respond(async () => {
    if (!body.confirmar) {
      throw new PurchaseError(400, "CONFIRMACION_REQUERIDA", "Confirma el alta para registrar el comercio.");
    }
    return registrarAltaComercioGuiada(getPool(), {
      razonSocial: String(body.razonSocial ?? ""),
      rucODni: String(body.rucODni ?? ""),
      celularCobro: String(body.celularCobro ?? ""),
      cuentaBancaria: typeof body.cuentaBancaria === "string" ? body.cuentaBancaria : undefined,
      nombreComercial: String(body.nombreComercial ?? ""),
      categoria: String(body.categoria ?? "Restaurante"),
      nombreSede: String(body.nombreSede ?? "Sede principal"),
      direccion: String(body.direccion ?? ""),
      horario: String(body.horario ?? "09:00-22:00"),
      mediosPago: Array.isArray(body.mediosPago) ? body.mediosPago.map(String) : ["efectivo", "yape"],
      platos: Array.isArray(body.platos) ? (body.platos as PlatoImportado[]) : [],
      aceptoTerminos: Boolean(body.aceptoTerminos),
      versionLegal: String(body.versionLegal ?? "v1.0-2026-12"),
    });
  });
}
