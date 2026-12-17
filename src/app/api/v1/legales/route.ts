import type { NextRequest } from "next/server";
import { respond } from "../../../../compra-servidor/http";
import { object, PurchaseError } from "../../../../compra-servidor/validacion";
import { compradorActual } from "../../../../cuentas/comprador";
import { sesionOperador } from "../../../../despacho/operador";
import { personalActual } from "../../../../gestion/sesion";
import { getPool } from "../../../../lib/db";
import { excedeLimite } from "../../../../lib/limite";
import {
  obtenerDocumentosLegales,
  registrarAceptacionLegal,
  verificarAceptacionLegal,
  versionLegalActual,
} from "../../../../piloto/legales";

export const dynamic = "force-dynamic";

async function titularSesion(request: NextRequest): Promise<{
  actorType: "comprador" | "comercio" | "repartidor";
  actorRef: string;
} | null> {
  const pool = getPool();
  const comprador = await compradorActual(pool, request).catch(() => null);
  if (comprador?.telefono) return { actorType: "comprador", actorRef: comprador.telefono };
  const personal = await personalActual(request).catch(() => null);
  if (personal?.comercio) return { actorType: "comercio", actorRef: personal.comercio };
  const tokOp = request.cookies.get("ayp_aliado")?.value ?? "";
  if (tokOp) {
    const op = await sesionOperador(pool, tokOp).catch(() => null);
    if (op?.rol === "repartidor" && op.riderId) return { actorType: "repartidor", actorRef: op.riderId };
  }
  return null;
}

export async function GET(request: NextRequest) {
  const docSlug = request.nextUrl.searchParams.get("docSlug") ?? "terminos-compradores";
  const reqRef = request.nextUrl.searchParams.get("actorRef");
  return respond(async () => {
    const titular = await titularSesion(request);
    if (reqRef && (!titular || reqRef !== titular.actorRef)) {
      throw new PurchaseError(403, "PROHIBIDO", "No puedes consultar la aceptación legal de otra persona.");
    }
    const estado = titular
      ? await verificarAceptacionLegal(getPool(), titular.actorType, titular.actorRef, docSlug)
      : null;
    return {
      versionActual: versionLegalActual(),
      documentos: obtenerDocumentosLegales(),
      estado,
    };
  });
}

export async function POST(request: NextRequest) {
  if (await excedeLimite(request, "legales-aceptar", 30, 10 * 60_000)) {
    return Response.json({ error: "Demasiadas solicitudes.", code: "LIMITE" }, { status: 429 });
  }
  const body = object(await request.json().catch(() => null));
  return respond(async () => {
    const titular = await titularSesion(request);
    if (!titular) {
      throw new PurchaseError(401, "SESION_REQUERIDA", "Inicia sesión para registrar tu aceptación legal.");
    }
    if (body.actorRef && String(body.actorRef) !== titular.actorRef) {
      throw new PurchaseError(403, "PROHIBIDO", "Solo puedes registrar tu propia aceptación legal.");
    }
    if (body.actorType && String(body.actorType) !== titular.actorType) {
      throw new PurchaseError(403, "PROHIBIDO", "El tipo de titular no coincide con tu sesión.");
    }
    const defectoSlug = titular.actorType === "comprador"
      ? "terminos-compradores"
      : titular.actorType === "comercio"
        ? "terminos-comercios"
        : "terminos-repartidores";
    return registrarAceptacionLegal(getPool(), {
      actorType: titular.actorType,
      actorRef: titular.actorRef,
      docSlug: typeof body.docSlug === "string" && body.docSlug ? body.docSlug : defectoSlug,
    });
  });
}
