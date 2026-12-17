import { NextResponse, type NextRequest } from "next/server";
import { PurchaseError } from "../../../../../compra-servidor/validacion";
import { desuscribirPush, estadoPush, suscribirPush } from "../../../../../avisos/push-servidor";
import { despacharVentaExterna } from "../../../../../despacho/externo";
import { getPool } from "../../../../../lib/db";
import { excedeLimite, registrarFalloUsuario, reiniciarFallosUsuario, verificarBloqueoFallosUsuario } from "../../../../../lib/limite";
import { versionLegalActual } from "../../../../../piloto/legales";
import { actualizarAtencion, atencion, configuracion, configurar, crearProducto, imagenesDeCarta, productos, publicarProducto } from "../../../../../gestion/carta";
import { autenticar, cambiarClave, cerrarSesion, ErrorGestion, personalActual, ponerCookie } from "../../../../../gestion/sesion";
import { aplicarEstado, pedidos, resumen } from "../../../../../gestion/turno";
import { avisosGestion } from "../../../../../gestion/avisos";
import { reclamacionesComercio, responderComercio } from "../../../../../reclamaciones/libro";
import { decidirPago } from "../../../../../pagos/confirmacion";
import { resenasComercio, responderResena } from "../../../../../resenas/resenas";
import { csvComercio, reporteComercio } from "../../../../../reportes/reportes";
import { cambiarCupon, crearCupon, listarCupones } from "../../../../../cupones/cupones";
import { planComercio } from "../../../../../planes/mensualidad";
import { crearIntencion } from "../../../../../proveedores/pasarela";
import { enviarMensajeChat, listarMensajesChat, MENSAJES_RAPIDOS, resolverObjetivoChat } from "../../../../../soporte/chat";
import { casosPorSede } from "../../../../../soporte/soporte";
import {
  activarModoOcupado, actualizarCapacidadSede, eliminarFechaEspecial, estadoOperativoSede,
  guardarFechaEspecial, listarFechasEspeciales, metricasTiemposSede, pausarSedeConDuracion,
} from "../../../../../tiempos/saturacion";
import { guardarProgramaSellos, obtenerProgramaSellos } from "../../../../../marketing/fidelizacion";
import { consultarMetricasMarketing } from "../../../../../marketing/medicion";
import { guardarPromocion, listarPromocionesPorSede } from "../../../../../marketing/promociones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ ruta: string[] }> };
const json = (datos: unknown, status = 200) => NextResponse.json(datos, { status, headers: { "Cache-Control": "private, no-store" } });

async function cuerpo(request: NextRequest, campos: string[]): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    throw new ErrorGestion(415, "Envía los datos como JSON.");
  const datos: unknown = await request.json().catch(() => null);
  if (!datos || Array.isArray(datos) || typeof datos !== "object" ||
      !Object.keys(datos).length || Object.keys(datos).some((campo) => !campos.includes(campo))) {
    throw new ErrorGestion(400, "Revisa los campos enviados.");
  }
  return datos as Record<string, unknown>;
}

async function exigirLegalComercio(comercioId: string) {
  const { rows: [m] } = await getPool().query<{ legal_version: string | null }>(
    "SELECT legal_version FROM merchants WHERE id=$1",
    [comercioId],
  );
  if (!m || m.legal_version !== versionLegalActual()) {
    throw new ErrorGestion(409, "Acepta los Términos y Condiciones para comercios vigentes antes de publicar cambios en tu carta.", "ACEPTAR_TERMINOS");
  }
}

async function atender(request: NextRequest, contexto: Contexto) {
  try {
    const { ruta } = await contexto.params;
    const [recurso, clave, accion] = ruta;
    const metodo = request.method;
    const origen = request.headers.get("origin");
    if (metodo !== "GET" && origen && origen !== request.nextUrl.origin && origen !== request.nextUrl.protocol + "//" + request.headers.get("host"))
      throw new ErrorGestion(403, "La acción debe realizarse desde el panel.");
    if (recurso === "sesion" && ruta.length === 1 && metodo === "POST") {
      if (await excedeLimite(request, "gestion-login", 30, 60_000)) {
        throw new ErrorGestion(429, "Demasiados intentos de ingreso. Espera un minuto.");
      }
      const { login, password } = await cuerpo(request, ["login", "password"]);
      const loginGest = String(login ?? "");
      if (await verificarBloqueoFallosUsuario("gestion-login-usuario", loginGest, 10)) {
        throw new ErrorGestion(429, "Demasiados intentos fallidos para este usuario. Espera 15 minutos.");
      }
      let token: string;
      try {
        token = await autenticar(login, password);
        await reiniciarFallosUsuario("gestion-login-usuario", loginGest);
      } catch (e) {
        await registrarFalloUsuario("gestion-login-usuario", loginGest, 10, 15 * 60_000);
        throw e;
      }
      const respuesta = json({ ok: true });
      ponerCookie(respuesta, request, token);
      return respuesta;
    }
    if (recurso === "sesion" && ruta.length === 1 && metodo === "DELETE") {
      await cerrarSesion(request);
      const respuesta = json({ ok: true });
      ponerCookie(respuesta, request, "");
      return respuesta;
    }
    if (recurso === "sesion" && ruta.length === 1 && metodo === "GET")
      return json(await personalActual(request, { permitirCambioPendiente: true }));
    if (recurso === "clave" && ruta.length === 1 && metodo === "POST")
      return json(await cambiarClave(request, await cuerpo(request, ["claveActual", "claveNueva"])));
    const personal = await personalActual(request);
    const sede = request.nextUrl.searchParams.get("sede");
    if (sede && sede !== personal.sede) throw new ErrorGestion(403, "Esta sede no está asignada a tu cuenta.");
    if (ruta.length === 1 && metodo === "GET") {
      switch (recurso) {
        case "sesion": return json(personal);
        case "pedidos": return json(await pedidos(personal));
        case "avisos": return json(await avisosGestion(personal));
        case "reclamaciones": return json(await reclamacionesComercio(getPool(), personal));
        case "resenas": return json(await resenasComercio(getPool(), personal));
        case "cupones": return json(await listarCupones(getPool(), personal));
        case "plan": return json(await planComercio(personal));
        case "reportes": return json(await reporteComercio(getPool(), personal, request.nextUrl.searchParams));
        case "reportes.csv": {
          const { nombre, contenido } = await csvComercio(getPool(), personal, request.nextUrl.searchParams);
          return new NextResponse(contenido, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nombre}"`, "Cache-Control": "private, no-store" } });
        }
        case "resumen": return json(await resumen(personal));
        case "productos": return json(await productos(personal));
        case "imagenes": return json(await imagenesDeCarta(personal));
        case "configuracion": return json(await configuracion(personal));
        case "atencion": return json(await atencion(personal));
        case "soporte": {
          if (personal.rol === "cocina") throw new ErrorGestion(403, "Cocina no accede a casos de soporte.");
          return json({ casos: await casosPorSede(getPool(), personal.sede) });
        }
        case "tiempos": {
          const pool = getPool();
          const [estado, fechasEspeciales, metricas, prog] = await Promise.all([
            estadoOperativoSede(pool, personal.sede),
            listarFechasEspeciales(pool, personal.sede),
            metricasTiemposSede(pool, personal.sede),
            pool.query(
              `SELECT reference AS referencia, scheduled_for AS "programadoPara", release_at AS "liberaEn",
                      buyer_name AS comprador, total_cents AS "totalCentimos"
                 FROM orders WHERE branch_id=$1 AND status='programado' ORDER BY scheduled_for ASC LIMIT 40`,
              [personal.sede],
            ),
          ]);
          return json({ estado, fechasEspeciales, metricas, programados: prog.rows });
        }
        case "marketing": {
          if (personal.rol === "cocina") throw new ErrorGestion(403, "Cocina no accede a marketing.");
          const branchParam = request.nextUrl.searchParams.get("branchId");
          if (branchParam && branchParam !== personal.sede) {
            throw new ErrorGestion(403, "No tienes permiso para ver promociones o métricas de otra sede.");
          }
          const pool = getPool();
          const [promociones, sellos, metricas] = await Promise.all([
            listarPromocionesPorSede(pool, personal.sede),
            obtenerProgramaSellos(pool, personal.sede),
            consultarMetricasMarketing(pool, { branchId: personal.sede }),
          ]);
          return json({ branchId: personal.sede, promociones, sellos, metricas });
        }
      }
    }
    if (recurso === "marketing") {
      if (personal.rol === "cocina") throw new ErrorGestion(403, "Cocina no gestiona marketing.");
      if (clave === "promos" && ruta.length === 2 && metodo === "POST") {
        const d = await cuerpo(request, ["id", "branchId", "nombre", "tipo", "descuentoPct", "minimoCentimos", "productIds", "iniciaEn", "terminaEn", "horaInicio", "horaFin", "activo"]);
        return json(await guardarPromocion(getPool(), d, personal.sede));
      }
      if (clave === "sellos" && ruta.length === 2 && metodo === "PUT") {
        const d = await cuerpo(request, ["branchId", "habilitado", "metaSellos", "descuentoPct", "minimoCentimos", "diasVencimiento"]);
        if (d.branchId && String(d.branchId) !== personal.sede) {
          throw new ErrorGestion(403, "No tienes permiso para editar sellos de otra sede.");
        }
        return json(await guardarProgramaSellos(getPool(), personal.sede, d));
      }
    }
    if (recurso === "tiempos") {
      if (personal.rol === "cocina") throw new ErrorGestion(403, "Cocina no puede cambiar tiempos ni pausas.");
      if (clave === "ocupado" && ruta.length === 2 && metodo === "POST") {
        const d = await cuerpo(request, ["extraMin", "duracionMin"]);
        return json(await activarModoOcupado(getPool(), personal.sede, personal.login, Number(d.extraMin ?? 0) as 0 | 10 | 20 | 30, d.duracionMin as 30 | 60 | 90 | null | undefined));
      }
      if (clave === "pausa" && ruta.length === 2 && metodo === "POST") {
        const d = await cuerpo(request, ["pausar", "duracionMin", "motivo"]);
        return json(await pausarSedeConDuracion(getPool(), personal.sede, personal.login, {
          pausar: Boolean(d.pausar),
          duracionMin: d.duracionMin as number | "dia" | undefined,
          motivo: typeof d.motivo === "string" ? d.motivo : undefined,
        }));
      }
      if (clave === "capacidad" && ruta.length === 2 && metodo === "PATCH") {
        if (personal.rol !== "dueno") throw new ErrorGestion(403, "Solo el dueño puede cambiar la capacidad de la sede.");
        const d = await cuerpo(request, ["capacityActive", "slotCapacity"]);
        return json(await actualizarCapacidadSede(getPool(), personal.sede, d as { capacityActive?: number; slotCapacity?: number }));
      }
      if (clave === "fechas" && ruta.length === 2 && metodo === "POST") {
        const d = await cuerpo(request, ["fecha", "cerrado", "apertura", "cierre", "etiqueta"]);
        return json({ fechasEspeciales: await guardarFechaEspecial(getPool(), personal.sede, d as Parameters<typeof guardarFechaEspecial>[2]) });
      }
      if (clave === "fechas" && accion && ruta.length === 3 && metodo === "DELETE") {
        return json({ fechasEspeciales: await eliminarFechaEspecial(getPool(), personal.sede, accion) });
      }
    }
    if (recurso === "pedidos" && clave && accion === "chat" && ruta.length === 3) {
      if (personal.rol === "cocina") throw new ErrorGestion(403, "Cocina no accede al chat con el comprador.");
      const obj = await resolverObjetivoChat(getPool(), { tipo: "pedido", referencia: clave, canal: "comprador_local", rol: "local", branchId: personal.sede });
      if (metodo === "GET") return json({ abierto: obj.abierto, mensajes: await listarMensajesChat(getPool(), "pedido", obj.id, "comprador_local"), rapidos: MENSAJES_RAPIDOS.local });
      if (metodo === "POST") {
        const d = await cuerpo(request, ["mensaje"]);
        return json(await enviarMensajeChat(getPool(), { targetType: "pedido", id: obj.id, abierto: obj.abierto, canal: "comprador_local", rol: "local", body: d.mensaje }));
      }
    }
    if (recurso === "pedidos" && clave && ruta.length === 2 && metodo === "GET")
      return json((await pedidos(personal, clave))[0]);
    if (recurso === "pedidos" && clave && accion === "estado" && ruta.length === 3 && metodo === "POST")
      return json(await aplicarEstado(personal, clave, await cuerpo(request, ["estado", "motivo", "cobroConfirmado", "extraPrepMinutes"])));
    if (recurso === "pedidos" && clave && accion === "pago" && ruta.length === 3 && metodo === "POST")
      return json(await decidirPago(getPool(), personal, clave, await cuerpo(request, ["decision", "motivo"])));
    if (recurso === "productos" && ruta.length === 1 && metodo === "POST") {
      await exigirLegalComercio(personal.comercio);
      return json(await crearProducto(personal, await cuerpo(request,
        ["nombre", "precioCentimos", "disponible", "imagen", "intento", "gruposOpciones"])));
    }
    if (recurso === "despacho-externo" && ruta.length === 1 && metodo === "POST")
      return json(await despacharVentaExterna(getPool(), personal, await cuerpo(request,
        ["comprador", "contacto", "zona", "fecha", "franja", "direccion", "detalle", "totalProductosCentimos", "medioPago", "pagaConCentimos", "intento"])));
    if (recurso === "productos" && clave && ruta.length === 2 && metodo === "PATCH") {
      await exigirLegalComercio(personal.comercio);
      return json(await publicarProducto(personal, clave, await cuerpo(request,
        ["nombre", "precioCentimos", "disponible", "imagen", "archivado", "versionEsperada", "gruposOpciones"])));
    }
    if (recurso === "configuracion" && ruta.length === 1 && metodo === "PATCH")
      return json(await configurar(personal, await cuerpo(request, ["diseno", "plan", "mediosPago", "celularBilletera", "titularBilletera"])));
    // 024 · Pago en línea de la mensualidad con la pasarela simulada.
    if (recurso === "plan" && clave === "pago-en-linea" && ruta.length === 2 && metodo === "POST")
      return json(await crearIntencion(personal, await cuerpo(request, ["estado"])));
    if (recurso === "reclamaciones" && clave && accion === "respuesta" && ruta.length === 3 && metodo === "POST")
      return json(await responderComercio(getPool(), personal, clave, await cuerpo(request, ["respuesta"])));
    if (recurso === "cupones" && ruta.length === 1 && metodo === "POST")
      return json(await crearCupon(getPool(), personal, await cuerpo(request, ["codigo", "tipo", "valor", "minimoCentimos", "desde", "hasta", "usosMaximos"])));
    if (recurso === "cupones" && clave && ruta.length === 2 && metodo === "PATCH")
      return json(await cambiarCupon(getPool(), personal, clave, await cuerpo(request, ["activo"])));
    if (recurso === "resenas" && clave && accion === "respuesta" && ruta.length === 3 && metodo === "POST")
      return json(await responderResena(getPool(), personal, clave, await cuerpo(request, ["respuesta"])));
    if (recurso === "atencion" && ruta.length === 1 && metodo === "PATCH")
      return json(await actualizarAtencion(personal, await cuerpo(request, ["horarios", "pedidosPausados", "deliveryPausado", "motivoPausa"])));
    // 030 · Avisos push del local (pedido nuevo y viaje soltado) en este navegador. Los recibe todo el personal de la sede.
    if (recurso === "push" && ruta.length === 1 && metodo === "GET") return json(await estadoPush(getPool(), { tipo: "sede", id: personal.sede }));
    if (recurso === "push" && ruta.length === 1 && metodo === "POST")
      return json(await suscribirPush(getPool(), { tipo: "sede", id: personal.sede }, await cuerpo(request, ["canal", "endpoint", "claves", "token", "plataforma", "eventos"])));
    if (recurso === "push" && clave === "baja" && ruta.length === 2 && metodo === "POST")
      return json(await desuscribirPush(getPool(), { tipo: "sede", id: personal.sede }, await cuerpo(request, ["endpoint", "token"])));
    return json({ error: "Operación del panel no encontrada." }, 404);
  } catch (error) {
    if (error instanceof PurchaseError) return json({ error: error.message, code: error.code }, error.status);
    if (error instanceof ErrorGestion)
      return json(error.codigo ? { error: error.message, code: error.codigo } : { error: error.message }, error.status);
    console.error("Gestión no disponible", error instanceof Error ? error.name : "error");
    return json({ error: "El panel no pudo completar la operación. Vuelve a consultar el pedido." }, 503);
  }
}

export { atender as GET, atender as POST, atender as PATCH, atender as DELETE };
