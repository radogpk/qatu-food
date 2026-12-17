import { env } from "../../../../../lib/entorno";
import { NextResponse, type NextRequest } from "next/server";
import {
  adminActual, auditoria, autenticarAdmin, cambiarComercio, cambiarPersonal, cerrarSesionAdmin, crearComercio, crearPersonal,
  crearSede, listarComercios, ponerCookieAdmin, restablecerAcceso,
} from "../../../../../admin/administracion";
import { ErrorGestion } from "../../../../../gestion/sesion";
import { getPool } from "../../../../../lib/db";
import { smsSimulados } from "../../../../../cuentas/comprador";
import { reintentarComprobante, registrarComprobanteManual } from "../../../../../proveedores/comprobantes";
import { intencionesAdmin } from "../../../../../proveedores/pasarela";
import { bandejaPush } from "../../../../../proveedores/push";
import { bandejaAvisos } from "../../../../../avisos/push-servidor";
import { bandejaSimulada, reclamacionesPlataforma, responderPlataforma } from "../../../../../reclamaciones/libro";
import { excedeLimite, registrarFalloUsuario, reiniciarFallosUsuario, verificarBloqueoFallosUsuario } from "../../../../../lib/limite";
import { moderarResena, resenasAdmin } from "../../../../../resenas/resenas";
import { reporteAdmin } from "../../../../../reportes/reportes";
import { resumenAdmin } from "../../../../../reportes/resumen-admin";
import { cambiarCiudad, ciudadesAdmin, crearCiudad } from "../../../../../admin/ciudades";
import { anularPago, cambiarAcompanamiento, emitirEstado, estadosAdmin, registrarActivacion, registrarPago } from "../../../../../planes/mensualidad";
import { enviosAdmin, guardarTarifaEnvios, liquidarEnvios } from "../../../../../envios/admin";
import { cambiarPromocion, crearPromocion, promocionesAdmin } from "../../../../../despacho/promocion-admin";
import { accionRepartidorAdmin, altaRepartidorAdmin, repartidoresAdmin } from "../../../../../despacho/repartidores-admin";
import { PurchaseError } from "../../../../../compra-servidor/validacion";
import { actualizarReglasSoporte, bandejaSoporteAdmin, escalarCasoALibro, resolverCasoAdmin } from "../../../../../soporte/soporte";
import { activarModoOcupado, estadoOperativoSede, metricasTiemposSede, pausarSedeConDuracion } from "../../../../../tiempos/saturacion";
import { cambiarRecargo, crearRecargo, guardarTarifa, guardarZona, repartoAdmin, ubicarSede } from "../../../../../despacho/reparto-admin";
import { eliminarBannerAdmin, guardarBannerAdmin, guardarColeccionAdmin, listarBannersAdmin, listarColeccionesAdmin } from "../../../../../marketing/banners";
import { consultarMetricasMarketing } from "../../../../../marketing/medicion";
import { enviarNovedadMarketing } from "../../../../../marketing/novedades";
import { actualizarPresupuestoAdmin, estadoPresupuestoMensual, guardarPromocion, listarPromocionesAdmin } from "../../../../../marketing/promociones";
import { actualizarConfiguracionReferidos, alertasReferidosAdmin, configuracionReferidos } from "../../../../../marketing/referidos";
import { descartarTrabajoFallido, estadoCola, reintentarTrabajoFallido } from "../../../../../cola/cola";
import { GET as consultarSaludLista } from "../../salud/lista/route";
import {
  confirmarConfiguracionTotp,
  estadoTotpAdmin,
  iniciarConfiguracionTotp,
  verificarTotpORecuperacion,
} from "../../../../../gestion/totp";
import { guardarCodigoInvitacion, guardarConfigPiloto, listarEsperaAdmin, obtenerConfigPiloto } from "../../../../../piloto/zona";
import { actualizarCapacitacionRepartidor, leerDocumentoRepartidor, listarDocumentosAdmin, revisarDocumentosRepartidor } from "../../../../../piloto/repartidores-docs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ ruta: string[] }> };

function json(valor: unknown, status = 200) {
  return NextResponse.json(valor, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function cuerpo(request: NextRequest, campos: string[]) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    throw new ErrorGestion(415, "Envía los datos como JSON.");
  const datos: unknown = await request.json().catch(() => null);
  if (!datos || Array.isArray(datos) || typeof datos !== "object" || Object.keys(datos).some(c => !campos.includes(c)))
    throw new ErrorGestion(400, "Revisa los campos enviados.");
  return datos as Record<string, unknown>;
}

async function atender(request: NextRequest, contexto: Contexto) {
  try {
    const { ruta } = await contexto.params;
    const [recurso, clave, accion] = ruta;
    const metodo = request.method;
    const origen = request.headers.get("origin");
    if (metodo !== "GET" && origen && origen !== request.nextUrl.origin && origen !== request.nextUrl.protocol + "//" + request.headers.get("host"))
      throw new ErrorGestion(403, "La acción debe realizarse desde el panel de administración.");
    if (recurso === "sesion" && ruta.length === 1 && metodo === "POST") {
      if (await excedeLimite(request, "admin-login", 10, 60_000)) throw new ErrorGestion(429, "Demasiados intentos de ingreso. Espera un minuto.");
      const { login, password, totp } = await cuerpo(request, ["login", "password", "totp"]);
      const loginStr = String(login ?? "");
      if (await verificarBloqueoFallosUsuario("admin-login-usuario", loginStr, 5)) {
        throw new ErrorGestion(429, "Demasiados intentos fallidos para este usuario. Espera 15 minutos.");
      }
      let tokenAdmin: string;
      try {
        tokenAdmin = await autenticarAdmin(login, password);
      } catch (e) {
        await registrarFalloUsuario("admin-login-usuario", loginStr, 5, 15 * 60_000);
        throw e;
      }
      const pool = getPool();
      const totpEstado = await estadoTotpAdmin(pool, loginStr);
      if (totpEstado.habilitado) {
        const codigo = typeof totp === "string" ? totp.trim() : "";
        if (!codigo) {
          return json({ error: "Ingresa tu código de verificación en dos pasos.", code: "REQUIERE_2FA", requiere2fa: true }, 401);
        }
        const valido = await verificarTotpORecuperacion(pool, loginStr, codigo);
        if (!valido) {
          await registrarFalloUsuario("admin-login-usuario", loginStr, 5, 15 * 60_000);
          return json({ error: "Código 2FA o de recuperación inválido.", code: "2FA_INVALIDO", requiere2fa: true }, 401);
        }
      }
      await reiniciarFallosUsuario("admin-login-usuario", loginStr);
      const respuesta = json({ ok: true });
      ponerCookieAdmin(respuesta, request, tokenAdmin);
      return respuesta;
    }
    if (recurso === "sesion" && ruta.length === 1 && metodo === "DELETE") {
      await cerrarSesionAdmin(request);
      const respuesta = json({ ok: true });
      ponerCookieAdmin(respuesta, request, "");
      return respuesta;
    }
    const admin = await adminActual(request);
    const poolAdmin = getPool();
    const totpActual = await estadoTotpAdmin(poolAdmin, admin.login);
    const esDemoBypass = env("DEMO") === "1" && admin.login === "admin.ayp";
    const rutaPermitidaSin2fa = (recurso === "sesion" && ruta.length === 1) || (recurso === "seguridad" && clave === "2fa");
    if (!totpActual.habilitado && !esDemoBypass && !rutaPermitidaSin2fa) {
      throw new ErrorGestion(403, "Configura y confirma tu verificación en dos pasos antes de usar el panel.", "CONFIGURA_2FA");
    }
    if (metodo === "GET" && ruta.length === 1) {
      if (recurso === "sesion") return json({ ...admin, requiereConfigurar2fa: !totpActual.habilitado && !esDemoBypass });
      if (recurso === "comercios") return json(await listarComercios());
      if (recurso === "auditoria") return json(await auditoria(request.nextUrl.searchParams));
      if (recurso === "reclamaciones") return json(await reclamacionesPlataforma(getPool()));
      if (recurso === "soporte") return json(await bandejaSoporteAdmin(getPool()));
      if (recurso === "tiempos") {
        const pool = getPool();
        const { rows: sedes } = await pool.query<{ id: string; comercio: string }>(
          "SELECT b.id, m.name AS comercio FROM branches b JOIN merchants m ON m.id=b.merchant_id ORDER BY b.id",
        );
        const lista = await Promise.all(sedes.map(async s => ({
          comercio: s.comercio,
          ...(await estadoOperativoSede(pool, s.id)),
          metricas: await metricasTiemposSede(pool, s.id),
        })));
        return json({ sedes: lista });
      }
      if (recurso === "correos") return json(await bandejaSimulada(getPool()));
      if (recurso === "sms") return json(await smsSimulados(getPool()));
      if (recurso === "push") return json(await bandejaPush(getPool()));
      if (recurso === "avisos-push") return json(await bandejaAvisos(getPool())); // 030
      if (recurso === "intenciones") return json(await intencionesAdmin());
      if (recurso === "reparto") return json(await repartoAdmin());
      if (recurso === "repartidores") return json(await repartidoresAdmin(getPool(), request.nextUrl.searchParams.get("fecha")));
      if (recurso === "promociones") return json(await promocionesAdmin());
      if (recurso === "envios") return json(await enviosAdmin());
      if (recurso === "resenas") return json(await resenasAdmin(getPool()));
      if (recurso === "reportes") return json(await reporteAdmin(getPool(), request.nextUrl.searchParams));
      if (recurso === "resumen") return json(await resumenAdmin(getPool()));
      if (recurso === "estados") return json(await estadosAdmin(request.nextUrl.searchParams));
      if (recurso === "ciudades") return json(await ciudadesAdmin());
      if (recurso === "marketing") {
        const pool = getPool();
        const [banners, colecciones, promociones, presupuesto, configReferidos, referidos, metricas] = await Promise.all([
          listarBannersAdmin(pool),
          listarColeccionesAdmin(pool),
          listarPromocionesAdmin(pool),
          estadoPresupuestoMensual(pool),
          configuracionReferidos(pool),
          alertasReferidosAdmin(pool),
          consultarMetricasMarketing(pool),
        ]);
        return json({ banners, colecciones, promociones, presupuesto, configReferidos, referidos, metricas });
      }
      if (recurso === "sistema") {
        const pool = getPool();
        const [saludRes, cola, { rows: errores }, { rows: respaldos }] = await Promise.all([
          consultarSaludLista(),
          estadoCola(pool),
          pool.query(
            `SELECT id, source AS origen, route AS ruta, message AS mensaje,
                    NULL::int AS "estadoHttp", created_at::text AS "creadoEn"
               FROM client_errors ORDER BY created_at DESC LIMIT 30`,
          ),
          pool.query(
            `SELECT id, kind AS tipo, status AS estado, file_path AS archivo, sha256,
                    size_bytes AS bytes, duration_ms AS "duracionMs", detail AS detalle,
                    created_at::text AS "creadoEn"
               FROM backup_runs ORDER BY created_at DESC LIMIT 20`,
          ),
        ]);
        const salud = await saludRes.json();
        return json({ salud, cola, errores, respaldos });
      }
      if (recurso === "piloto") {
        const pool = getPool();
        const [config, espera, documentos, totp] = await Promise.all([
          obtenerConfigPiloto(pool),
          listarEsperaAdmin(pool),
          listarDocumentosAdmin(pool),
          estadoTotpAdmin(pool, admin.login),
        ]);
        return json({ config, espera, documentos, totp });
      }
    }
    if (recurso === "piloto" && clave === "documentos" && accion && ruta.length === 3 && metodo === "GET") {
      const doc = await leerDocumentoRepartidor(getPool(), accion, admin.login);
      return new NextResponse(new Uint8Array(doc.buffer), {
        status: 200,
        headers: { "Content-Type": doc.mimeType, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
      });
    }
    if (recurso === "piloto" && clave === "zona" && ruta.length === 2 && metodo === "PUT") {
      const d = await cuerpo(request, ["activo", "poligono", "metaComercios", "metaRepartidores"]);
      return json(await guardarConfigPiloto(getPool(), d as never));
    }
    if (recurso === "piloto" && clave === "invitacion" && ruta.length === 2 && metodo === "POST") {
      const d = await cuerpo(request, ["codigo"]);
      return json(await guardarCodigoInvitacion(getPool(), String(d.codigo ?? "")));
    }
    if (recurso === "piloto" && clave === "repartidores" && accion && ruta[3] === "revisar" && ruta.length === 4 && metodo === "POST") {
      const d = await cuerpo(request, ["decision", "motivo"]);
      const dec = d.decision === "aprobado" ? "aprobado" : "rechazado";
      return json(await revisarDocumentosRepartidor(getPool(), accion, dec, typeof d.motivo === "string" ? d.motivo : undefined, admin.login));
    }
    if (recurso === "piloto" && clave === "repartidores" && accion && ruta[3] === "capacitacion" && ruta.length === 4 && metodo === "POST") {
      const d = await cuerpo(request, ["efectivo", "seguridad", "trato"]);
      return json(await actualizarCapacitacionRepartidor(getPool(), accion, d as never));
    }
    if (recurso === "seguridad" && clave === "2fa" && ruta.length === 2 && metodo === "GET") {
      return json(totpActual);
    }
    if (recurso === "seguridad" && clave === "2fa" && ruta.length === 2 && metodo === "POST") {
      if (totpActual.habilitado) {
        const d = await cuerpo(request, ["password", "codigoActual"]);
        const pass = typeof d.password === "string" ? d.password : "";
        const cod = typeof d.codigoActual === "string" ? d.codigoActual : "";
        if (!pass || !cod) {
          throw new ErrorGestion(403, "Para reiniciar el 2FA ingresa tu contraseña actual y un código válido.", "REAUTENTICACION_REQUERIDA");
        }
        await autenticarAdmin(admin.login, pass);
        const okCod = await verificarTotpORecuperacion(poolAdmin, admin.login, cod);
        if (!okCod) {
          throw new ErrorGestion(403, "El código actual de 2FA o recuperación es inválido.", "2FA_INVALIDO");
        }
        await poolAdmin.query(
          `INSERT INTO admin_audit(actor, accion, entidad, entidad_id, despues)
           VALUES($1, 'reiniciar_2fa', 'administrador', $1, '{"pendiente":true}'::jsonb)`,
          [admin.login],
        );
      }
      return json(await iniciarConfiguracionTotp(poolAdmin, admin.login));
    }
    if (recurso === "seguridad" && clave === "2fa" && accion === "confirmar" && ruta.length === 3 && metodo === "POST") {
      const d = await cuerpo(request, ["codigo"]);
      return json(await confirmarConfiguracionTotp(poolAdmin, admin.login, String(d.codigo ?? "")));
    }
    if (recurso === "comercios" && ruta.length === 1 && metodo === "POST")
      return json(await crearComercio(admin, await cuerpo(request, ["nombre", "slug", "categoria", "plan", "diseno", "dominio", "sede", "dueno", "razonSocial", "ruc"])));
    if (recurso === "comercios" && clave && ruta.length === 2 && metodo === "PATCH")
      return json(await cambiarComercio(admin, clave, await cuerpo(request, ["nombre", "categoria", "plan", "publicado", "motivo", "razonSocial", "ruc"])));
    // 023 · Ciudades.
    if (recurso === "ciudades" && ruta.length === 1 && metodo === "POST")
      return json(await crearCiudad(admin, await cuerpo(request, ["slug", "nombre", "region"])));
    if (recurso === "ciudades" && clave && ruta.length === 2 && metodo === "PATCH")
      return json(await cambiarCiudad(admin, clave, await cuerpo(request, ["activa"])));
    // 022 · Planes y mensualidad.
    if (recurso === "comercios" && clave && accion === "acompanamiento" && ruta.length === 3 && metodo === "PATCH")
      return json(await cambiarAcompanamiento(admin, clave, await cuerpo(request, ["activo"])));
    if (recurso === "comercios" && clave && accion === "activacion" && ruta.length === 3 && metodo === "POST")
      return json(await registrarActivacion(admin, clave));
    if (recurso === "estados" && ruta.length === 1 && metodo === "POST")
      return json(await emitirEstado(admin, await cuerpo(request, ["comercio", "periodo"])));
    if (recurso === "estados" && clave && accion === "pagos" && ruta.length === 3 && metodo === "POST")
      return json(await registrarPago(admin, clave, await cuerpo(request, ["importeCentimos", "medio", "referencia", "fecha"])));
    // 024 · Reintento de un comprobante pendiente ante el proveedor.
    if (recurso === "comprobantes" && clave && accion === "reintento" && ruta.length === 3 && metodo === "POST")
      return json(await reintentarComprobante(admin, clave));
    if (recurso === "comprobantes" && clave && accion === "manual" && ruta.length === 3 && metodo === "POST") {
      const d = await cuerpo(request, ["numero"]);
      return json(await registrarComprobanteManual(admin, clave, String(d.numero ?? "")));
    }
    if (recurso === "pagos" && clave && accion === "anulacion" && ruta.length === 3 && metodo === "POST")
      return json(await anularPago(admin, clave, await cuerpo(request, ["motivo"])));
    if (recurso === "comercios" && clave && accion === "sedes" && ruta.length === 3 && metodo === "POST")
      return json(await crearSede(admin, clave, await cuerpo(request, ["nombre", "direccion", "ciudad"])));
    if (recurso === "sedes" && clave && accion === "personal" && ruta.length === 3 && metodo === "POST")
      return json(await crearPersonal(admin, clave, await cuerpo(request, ["login", "rol"])));
    if (recurso === "personal" && clave && accion === "restablecer" && ruta.length === 3 && metodo === "POST")
      return json(await restablecerAcceso(admin, clave, await cuerpo(request, ["motivo"])));
    if (recurso === "personal" && clave && ruta.length === 2 && metodo === "PATCH")
      return json(await cambiarPersonal(admin, clave, await cuerpo(request, ["activo", "motivo"])));
    if (recurso === "resenas" && clave && accion === "moderacion" && ruta.length === 3 && metodo === "POST")
      return json(await moderarResena(admin, clave, await cuerpo(request, ["oculta", "motivo"])));
    if (recurso === "reclamaciones" && clave && accion === "respuesta" && ruta.length === 3 && metodo === "POST")
      return json(await responderPlataforma(getPool(), admin.login, clave, await cuerpo(request, ["respuesta"])));
    if (recurso === "soporte" && clave === "reglas" && ruta.length === 2 && metodo === "PUT")
      return json(await actualizarReglasSoporte(getPool(), admin.login, await cuerpo(request, ["autoLimitCents", "autoMax30d", "reportWindowHours", "merchantAcceptMinutes", "slaFirstResponseMinutes", "chatRetentionDays"])));
    if (recurso === "soporte" && clave && accion === "resolver" && ruta.length === 3 && metodo === "POST")
      return json(await resolverCasoAdmin(getPool(), admin.login, clave, await cuerpo(request, ["estado", "montoAprobadoCentimos", "formaDevolucion", "numeroOperacion", "responsable", "notaInterna"]) as Parameters<typeof resolverCasoAdmin>[3]));
    if (recurso === "soporte" && clave && accion === "escalar" && ruta.length === 3 && metodo === "POST")
      return json(await escalarCasoALibro(getPool(), clave, await cuerpo(request, ["documentoTipo", "documentoNumero", "domicilio", "email"]) as Parameters<typeof escalarCasoALibro>[2]));
    if (recurso === "tiempos" && clave && ruta.length === 2 && metodo === "POST") {
      const d = await cuerpo(request, ["accion", "extraMin", "duracionMin", "pausar", "motivo"]);
      if (d.accion === "ocupado") {
        return json(await activarModoOcupado(getPool(), clave, admin.login, Number(d.extraMin ?? 0) as 0 | 10 | 20 | 30, d.duracionMin as 30 | 60 | 90 | null | undefined));
      }
      return json(await pausarSedeConDuracion(getPool(), clave, admin.login, {
        pausar: Boolean(d.pausar),
        duracionMin: d.duracionMin as number | "dia" | undefined,
        motivo: typeof d.motivo === "string" ? d.motivo : undefined,
      }));
    }
    if (recurso === "marketing") {
      const pool = getPool();
      if (clave === "banners" && ruta.length === 2 && metodo === "POST") {
        const d = await cuerpo(request, ["id", "titulo", "subtitulo", "altText", "imagenBase64", "colorFondo", "destinoTipo", "destinoValor", "vertical", "zona", "iniciaEn", "terminaEn", "orden", "activo"]);
        return json(await guardarBannerAdmin(pool, d));
      }
      if (clave === "banners" && accion && ruta.length === 3 && metodo === "DELETE") {
        return json(await eliminarBannerAdmin(pool, accion));
      }
      if (clave === "colecciones" && ruta.length === 2 && metodo === "POST") {
        const d = await cuerpo(request, ["id", "slug", "titulo", "subtitulo", "tipo", "reglaTipo", "reglaParam", "orden", "activo", "items"]);
        return json(await guardarColeccionAdmin(pool, d));
      }
      if (clave === "promos" && ruta.length === 2 && metodo === "POST") {
        const d = await cuerpo(request, ["id", "pagador", "branchId", "porcentajeLocal", "nombre", "tipo", "descuentoPct", "minimoCentimos", "productIds", "iniciaEn", "terminaEn", "horaInicio", "horaFin", "activo"]);
        return json(await guardarPromocion(pool, d, null));
      }
      if (clave === "presupuesto" && ruta.length === 2 && metodo === "PUT") {
        const d = await cuerpo(request, ["mes", "topeCentimos"]);
        return json(await actualizarPresupuestoAdmin(pool, { mes: typeof d.mes === "string" ? d.mes : undefined, topeCentimos: Number(d.topeCentimos ?? 0) }));
      }
      if (clave === "referidos-config" && ruta.length === 2 && metodo === "PUT") {
        const d = await cuerpo(request, ["descuentoInvitadoCentimos", "premioInvitadorCentimos", "pedidoMinimoCentimos", "topeMensualPremios", "diasVencimientoPromo"]);
        return json(await actualizarConfiguracionReferidos(pool, d));
      }
      if (clave === "novedades" && ruta.length === 2 && metodo === "POST") {
        const d = await cuerpo(request, ["contacto", "titulo", "cuerpo", "url"]);
        return json(await enviarNovedadMarketing(pool, { contacto: String(d.contacto ?? ""), titulo: String(d.titulo ?? ""), cuerpo: String(d.cuerpo ?? ""), url: typeof d.url === "string" ? d.url : "/" }));
      }
    }
    if (recurso === "envios" && ruta[1] === "tarifa" && ruta.length === 2 && metodo === "PUT")
      return json(await guardarTarifaEnvios(admin, await cuerpo(request, ["aliado", "activa", "provisional", "baseCentimos", "incluidosM", "porKmCentimos",
        "minimoCentimos", "maxM", "medianoCentimos", "grandeCentimos", "aliadoBps"])));
    if (recurso === "envios" && ruta[1] === "liquidar" && ruta.length === 3 && metodo === "POST")
      return json(await liquidarEnvios(admin, ruta[2]));
    if (recurso === "promociones" && ruta.length === 1 && metodo === "POST")
      return json(await crearPromocion(admin, await cuerpo(request, ["nombre", "zona", "desde", "hasta", "minimoCentimos", "topeCentimos", "presupuestoCentimos"])), 201);
    if (recurso === "promociones" && ruta.length === 2 && metodo === "PATCH")
      return json(await cambiarPromocion(admin, ruta[1], await cuerpo(request, ["activa"])));
    // 029 · Repartidores con cuenta propia.
    if (recurso === "repartidores" && ruta.length === 1 && metodo === "POST")
      return json(await altaRepartidorAdmin(getPool(), admin, await cuerpo(request, ["operador", "nombre", "usuario", "celular", "vehiculo", "placa", "tipoDocumento", "documento", "capacidad", "zona"])), 201);
    if (recurso === "repartidores" && clave && ruta.length === 2 && metodo === "PATCH")
      return json(await accionRepartidorAdmin(getPool(), admin, clave, await cuerpo(request, ["accion", "motivo", "capacidad", "zona"])));
    if (recurso === "sistema" && clave === "cola" && accion && ruta.length === 4 && ruta[3] === "reintentar" && metodo === "POST")
      return json(await reintentarTrabajoFallido(getPool(), accion));
    if (recurso === "sistema" && clave === "cola" && accion && ruta.length === 3 && metodo === "DELETE")
      return json(await descartarTrabajoFallido(getPool(), accion));
    if (recurso === "reparto") {
      const [, tipo, id, sub, nombre] = ruta;
      if (tipo === "aliados" && id && sub === "tarifa" && ruta.length === 4 && metodo === "PUT")
        return json(await guardarTarifa(admin, id, await cuerpo(request, ["activa", "incluidosM", "porKmCentimos", "maxM", "extraBps"])));
      if (tipo === "aliados" && id && sub === "zonas" && nombre && ruta.length === 5 && metodo === "PUT")
        return json(await guardarZona(admin, id, nombre, await cuerpo(request, ["poligono"])));
      if (tipo === "aliados" && id && sub === "recargos" && ruta.length === 4 && metodo === "POST")
        return json(await crearRecargo(admin, id, await cuerpo(request, ["nombre", "centimos", "franja"])));
      if (tipo === "recargos" && id && ruta.length === 3 && metodo === "PATCH")
        return json(await cambiarRecargo(admin, id, await cuerpo(request, ["activo"])));
      if (tipo === "sedes" && id && ruta.length === 3 && metodo === "PUT")
        return json(await ubicarSede(admin, id, await cuerpo(request, ["lat", "lng"])));
    }
    return json({ error: "Operación de administración no encontrada." }, 404);
  } catch (error) {
    if (error instanceof PurchaseError) return json({ error: error.message, code: error.code }, error.status);
    if (error instanceof ErrorGestion)
      return json(error.codigo ? { error: error.message, code: error.codigo } : { error: error.message }, error.status);
    console.error("Administración no disponible", error instanceof Error ? error.name : "error"); if (env("DEPURAR")) console.error(error);
    return json({ error: "La administración no pudo completar la operación." }, 503);
  }
}

export { atender as GET, atender as POST, atender as PATCH, atender as DELETE, atender as PUT };
