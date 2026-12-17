import { MARCA } from '../../../../../marca';
import { NextResponse, type NextRequest } from "next/server";
import {
  agregarDireccion, borrarDireccion, cambiarNombre, compradorActual, ingresar, pedirCodigo, perfil, ponerCookieCliente,
  repetirPedido, requiereComprador, salir,
} from "../../../../../cuentas/comprador";
import { ErrorGestion } from "../../../../../gestion/sesion";
import { getPool } from "../../../../../lib/db";
import { excedeLimite, excedeLimiteObjetivo } from "../../../../../lib/limite";
import { listarTarjetasComprador } from "../../../../../marketing/fidelizacion";
import {
  actualizarConsentimientoMarketing, listarNovedadesComprador, marcarNovedadLeida, obtenerConsentimientoMarketing,
} from "../../../../../marketing/novedades";
import { resumenReferidosComprador } from "../../../../../marketing/referidos";
import { ingresoCompradorActivo } from "../../../../../proveedores/proveedores";
import { consultarSaldo } from "../../../../../soporte/saldo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ ruta: string[] }> };
const json = (datos: unknown, status = 200) => NextResponse.json(datos, { status, headers: { "Cache-Control": "private, no-store" } });

async function cuerpo(request: NextRequest, campos: string[]) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ErrorGestion(415, "Envía los datos como JSON.");
  const datos: unknown = await request.json().catch(() => null);
  if (!datos || typeof datos !== "object" || Array.isArray(datos) || Object.keys(datos).some(k => !campos.includes(k))) {
    throw new ErrorGestion(400, "Revisa los datos enviados.");
  }
  return datos as Record<string, unknown>;
}

async function atender(request: NextRequest, contexto: Contexto) {
  try {
    const ruta = (await contexto.params).ruta;
    const [recurso, clave, accion] = ruta;
    const metodo = request.method;
    const origen = request.headers.get("origin");
    if (metodo !== "GET" && origen && origen !== request.nextUrl.origin && origen !== request.nextUrl.protocol + "//" + request.headers.get("host")) {
      throw new ErrorGestion(403, `La acción debe realizarse desde la página de ${MARCA.nombre}.`);
    }
    const pool = getPool();
    if (recurso === "codigo" && ruta.length === 1 && metodo === "POST") {
      if (!ingresoCompradorActivo()) {
        throw new ErrorGestion(403, "El ingreso con código está desactivado en este piloto.", "INGRESO_APAGADO");
      }
      if (await excedeLimite(request, "codigo-comprador", 10, 10 * 60_000)) throw new ErrorGestion(429, "Demasiadas solicitudes de código. Espera unos minutos.");
      const datos = await cuerpo(request, ["telefono"]);
      const telNorm = String(datos.telefono ?? "").replace(/\D+/g, "");
      if (telNorm) {
        if (await excedeLimiteObjetivo("codigo-celular-15m", telNorm, 3, 15 * 60_000)) {
          throw new ErrorGestion(429, "Demasiadas solicitudes para este celular. Espera 15 minutos.", "DEMASIADOS_CODIGOS");
        }
        if (await excedeLimiteObjetivo("codigo-celular-24h", telNorm, 10, 24 * 3600_000)) {
          throw new ErrorGestion(429, "Límite diario de códigos alcanzado para este celular.", "DEMASIADOS_CODIGOS");
        }
      }
      return json(await pedirCodigo(pool, datos));
    }
    if (recurso === "sesion" && ruta.length === 1) {
      if (metodo === "GET") {
        if (!ingresoCompradorActivo()) {
          return json({ comprador: null, direcciones: [], saldoCentimos: 0, ingresoApagado: true });
        }
        const comprador = await compradorActual(pool, request);
        return json({
          comprador,
          direcciones: comprador ? (await perfil(pool, comprador)).direcciones : [],
          saldoCentimos: comprador ? (await consultarSaldo(pool, comprador.telefono)).saldoCentimos : 0,
          ingresoApagado: false,
        });
      }
      if (metodo === "POST") {
        if (!ingresoCompradorActivo()) {
          throw new ErrorGestion(403, "El ingreso con código está desactivado en este piloto.", "INGRESO_APAGADO");
        }
        if (await excedeLimite(request, "ingreso-comprador", 20, 10 * 60_000)) throw new ErrorGestion(429, "Demasiados intentos. Espera unos minutos.");
        const { token, comprador } = await ingresar(pool, await cuerpo(request, ["telefono", "codigo"]));
        const respuesta = json({ comprador });
        ponerCookieCliente(respuesta, request, token);
        return respuesta;
      }
      if (metodo === "DELETE") {
        await salir(pool, request);
        const respuesta = json({ ok: true });
        ponerCookieCliente(respuesta, request, "");
        return respuesta;
      }
    }
    const comprador = await requiereComprador(pool, request);
    if (recurso === "saldo" && ruta.length === 1 && metodo === "GET") return json(await consultarSaldo(pool, comprador.telefono));
    if (recurso === "marketing" && ruta.length === 1 && metodo === "GET") {
      const [saldo, referidos, sellos, novedades, consentimiento] = await Promise.all([
        consultarSaldo(pool, comprador.telefono),
        resumenReferidosComprador(pool, comprador.telefono),
        listarTarjetasComprador(pool, comprador.telefono),
        listarNovedadesComprador(pool, comprador.telefono),
        obtenerConsentimientoMarketing(pool, comprador.telefono),
      ]);
      return json({ saldo, referidos, sellos, novedades, consentimiento });
    }
    if (recurso === "marketing" && clave === "consentimiento" && ruta.length === 2 && metodo === "POST") {
      const d = await cuerpo(request, ["aceptado"]);
      return json(await actualizarConsentimientoMarketing(pool, comprador.telefono, Boolean(d.aceptado)));
    }
    if (recurso === "marketing" && clave === "novedades" && accion && ruta.length === 3 && metodo === "POST") {
      return json(await marcarNovedadLeida(pool, comprador.telefono, accion));
    }
    if (recurso === "perfil" && ruta.length === 1 && metodo === "GET") return json(await perfil(pool, comprador));
    if (recurso === "perfil" && ruta.length === 1 && metodo === "PATCH") return json(await cambiarNombre(pool, comprador, await cuerpo(request, ["nombre"])));
    if (recurso === "direcciones" && ruta.length === 1 && metodo === "POST")
      return json(await agregarDireccion(pool, comprador, await cuerpo(request, ["etiqueta", "direccion", "referencia"])));
    if (recurso === "direcciones" && clave && ruta.length === 2 && metodo === "DELETE") return json(await borrarDireccion(pool, comprador, clave));
    if (recurso === "pedidos" && clave && accion === "repetir" && ruta.length === 3 && metodo === "POST") return json(await repetirPedido(pool, comprador, clave));
    return json({ error: "Operación de la cuenta no encontrada." }, 404);
  } catch (error) {
    if (error instanceof ErrorGestion) return json(error.codigo ? { error: error.message, code: error.codigo } : { error: error.message }, error.status);
    console.error("Cuenta de comprador no disponible", error instanceof Error ? error.name : "error");
    return json({ error: "No se pudo completar la operación. Vuelve a intentarlo." }, 503);
  }
}

export { atender as GET, atender as POST, atender as PATCH, atender as DELETE };
