import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../../lib/db";
import { env } from "../../../../../lib/entorno";
import { excedeLimite, registrarFalloUsuario, reiniciarFallosUsuario, verificarBloqueoFallosUsuario } from "../../../../../lib/limite";
import { registrarAceptacionLegal, verificarAceptacionLegal, versionLegalActual } from "../../../../../piloto/legales";
import { object,PurchaseError } from "../../../../../compra-servidor/validacion";
import { registrarPosicion } from "../../../../../despacho/posicion";
import { actuarEnvio,enviosOperador,posicionEnvio } from "../../../../../envios/envios";
import { actuarOperador,autenticarOperador,cambiarTurno,salirOperador,sesionOperador,turnoOperador,viajesOperador } from "../../../../../despacho/operador";
import { asignarManual,barrerOfertas,ofertasRepartidor,responderOferta,soltarViaje } from "../../../../../despacho/asignacion";
import { desuscribirPush,despacharAvisos,estadoPush,suscribirPush } from "../../../../../avisos/push-servidor";
import { accionRepartidor,ajustarPlazo,altaRepartidor,cambiarClaveRepartidor,cambiarTurnoRepartidor,cerrarCuadre,cuadreDelDia,
  listarRepartidores,turnoRepartidor,ubicarRepartidor,ajustarReglas,reglasOperador,liquidacionOperador } from "../../../../../despacho/repartidores";
import { enviarMensajeChat, listarMensajesChat, MENSAJES_RAPIDOS, resolverObjetivoChat } from "../../../../../soporte/chat";
import { subirDocumentoRepartidor } from "../../../../../piloto/repartidores-docs";
import { casosPorOperador } from "../../../../../soporte/soporte";
export const dynamic="force-dynamic";
type Contexto={params:Promise<{ruta:string[]}>};
const cookie="ayp_aliado";
const json=(r:unknown,status=200)=>NextResponse.json(r,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
const cuerpo=async(request:NextRequest)=>object(await request.json().catch(()=>null));

async function atender(request:NextRequest,context:Contexto) {
  try {
    const {ruta}=await context.params;
    const [recurso,referencia,accion]=ruta;
    const pool=getPool(), metodo=request.method, token=request.cookies.get(cookie)?.value ?? "";
    const origin=request.headers.get("origin");
    if (metodo!=="GET" && origin && origin!==request.nextUrl.origin && origin!==request.nextUrl.protocol+"//"+request.headers.get("host")) {
      throw new PurchaseError(403,"ORIGEN_INVALIDO","Usa el portal del aliado.");
    }
    if (metodo==="POST" && recurso!=="documentos" && !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      throw new PurchaseError(415,"DATOS_INVALIDOS","Envía los datos como JSON.");
    }
    if (ruta.length===1 && recurso==="sesion" && (metodo==="POST" || metodo==="DELETE")) {
      let nuevo="";
      if (metodo==="POST") {
        if (await excedeLimite(request,"operador-login",30,60_000)) {
          throw new PurchaseError(429,"LIMITE_INGRESO","Demasiados intentos de ingreso. Espera un minuto.");
        }
        const datos=await cuerpo(request);
        const loginOp = String(datos.login ?? "");
        if (await verificarBloqueoFallosUsuario("operador-login-usuario", loginOp, 10)) {
          throw new PurchaseError(429, "LIMITE_INGRESO", "Demasiados intentos fallidos para este usuario. Espera 15 minutos.");
        }
        try {
          nuevo=await autenticarOperador(pool,datos.login,datos.password);
          await reiniciarFallosUsuario("operador-login-usuario", loginOp);
        } catch (e) {
          await registrarFalloUsuario("operador-login-usuario", loginOp, 10, 15 * 60_000);
          throw e;
        }
      } else await salirOperador(pool,token);
      const respuesta=json({ok:true});
      respuesta.cookies.set(cookie,nuevo,{httpOnly:true,sameSite:"lax",path:"/api/v1/operador",
        secure:request.nextUrl.protocol==="https:",maxAge:nuevo ? 28800 : 0});
      return respuesta;
    }
    const actual=await sesionOperador(pool,token);
    if (ruta.length===1 && recurso==="sesion" && metodo==="GET") {
      let requiereAceptarTerminos = false;
      if (actual.rol === "repartidor" && actual.riderId) {
        const { rows: [lv] } = await pool.query<{ legal_version: string | null }>("SELECT legal_version FROM delivery_riders WHERE id=$1", [actual.riderId]);
        requiereAceptarTerminos = lv?.legal_version !== versionLegalActual();
      }
      return json({login:actual.login,rol:actual.rol,nombre:actual.nombre,debeCambiarClave:actual.debeCambiarClave,requiereAceptarTerminos,versionLegal:versionLegalActual()});
    }
    const limitePosicion=async ()=>{
      if (await excedeLimite(request,"operador-posicion",120,60_000)) throw new PurchaseError(429,"LIMITE_POSICION","Demasiadas posiciones. Espera un momento.");
    };

    // ---- 029 · Repartidor con cuenta propia ----
    if (actual.rol==="repartidor") {
      const rider={id:actual.riderId!,carrierId:actual.id};
      if (metodo==="POST" && recurso==="clave" && ruta.length===1) return json(await cambiarClaveRepartidor(pool,rider.id,await cuerpo(request)));
      if (actual.debeCambiarClave) throw new PurchaseError(403,"CLAVE_TEMPORAL","Cambia tu clave temporal antes de recibir viajes.");
      if (metodo==="GET" && ruta.length===1) {
        if (recurso==="ofertas") {
          const { rows: [lv] } = await pool.query<{ legal_version: string | null }>("SELECT legal_version FROM delivery_riders WHERE id=$1", [rider.id]);
          if (lv?.legal_version !== versionLegalActual()) {
            throw new PurchaseError(409, "ACEPTAR_TERMINOS", "Debes aceptar los términos para repartidores vigentes.");
          }
          await barrerOfertas(pool,rider.carrierId);
          return json(await ofertasRepartidor(pool,rider.id));
        }
        if (recurso==="viajes") return json(await viajesOperador(pool,rider.carrierId,rider.id));
        if (recurso==="envios") return json(await enviosOperador(pool,rider.carrierId,rider.id));
        if (recurso==="turno") return json(await turnoRepartidor(pool,rider.id));
        if (recurso==="documentos") {
          const [{ rows: [info] }, { rows: docs }, legal] = await Promise.all([
            pool.query("SELECT docs_status AS \"estadoDocs\", docs_review_note AS motivo, training_completed AS \"capacitacionCompleta\" FROM delivery_riders WHERE id=$1", [rider.id]),
            pool.query("SELECT id, doc_type AS tipo, status AS estado, review_note AS motivo, created_at::text AS \"creadoEn\" FROM driver_documents WHERE rider_id=$1 ORDER BY doc_type", [rider.id]),
            verificarAceptacionLegal(pool, "repartidor", rider.id, "terminos-repartidores"),
          ]);
          return json({ ...info, documentos: docs, legalVigente: legal.vigente });
        }
      }
      if (metodo==="POST" && recurso==="legales" && ruta.length===1) {
        return json(await registrarAceptacionLegal(pool, { actorType: "repartidor", actorRef: rider.id, docSlug: "terminos-repartidores" }));
      }
      if (metodo==="POST" && recurso==="documentos" && ruta.length===1) {
        const form = await request.formData();
        const tipo = String(form.get("tipo") ?? "");
        const archivo = form.get("archivo");
        if (!(archivo instanceof File)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Adjunta una imagen del documento.");
        return json(await subirDocumentoRepartidor(pool, rider.id, tipo, Buffer.from(await archivo.arrayBuffer())), 201);
      }
      if (metodo==="POST" && recurso==="ofertas" && ruta.length===2) return json(await responderOferta(pool,rider,referencia,await cuerpo(request)));
      // 030 · Soltar un viaje aceptado, solo antes de recogerlo.
      if (metodo==="POST" && (recurso==="viajes" || recurso==="envios") && ruta.length===3 && accion==="soltar") {
        const r=await soltarViaje(pool,rider,recurso==="viajes" ? "viaje" : "envio",referencia,await cuerpo(request));
        void despacharAvisos(pool).catch(()=>{});
        return json(r);
      }
      // 030 · Avisos push de ofertas en este teléfono.
      if (recurso==="avisos" && ruta.length===1) {
        const destino={tipo:"repartidor" as const,id:rider.id};
        if (metodo==="GET") return json(await estadoPush(pool,destino));
        if (metodo==="POST") return json(await suscribirPush(pool,destino,await cuerpo(request)));
      }
      if (metodo==="POST" && recurso==="avisos" && ruta.length===2 && referencia==="baja") return json(await desuscribirPush(pool,{tipo:"repartidor",id:rider.id},await cuerpo(request)));
      if (metodo==="POST" && recurso==="turno" && ruta.length===1) return json(await cambiarTurnoRepartidor(pool,rider,await cuerpo(request)));
      if (metodo==="POST" && recurso==="ubicacion" && ruta.length===1) { await limitePosicion(); return json(await ubicarRepartidor(pool,rider.id,await cuerpo(request))); }
      if (metodo==="POST" && (recurso==="viajes" || recurso==="envios") && ruta.length===3 && accion==="posicion") {
        await limitePosicion();
        const datos=await cuerpo(request);
        const tabla=recurso==="viajes"
          ? "SELECT 1 FROM delivery_trips t JOIN orders o ON o.id=t.order_id WHERE o.reference=$1 AND t.rider_id=$2"
          : "SELECT 1 FROM parcels WHERE reference=$1 AND rider_id=$2";
        if (!(await pool.query(tabla,[referencia,rider.id])).rowCount) throw new PurchaseError(404,"VIAJE_DESCONOCIDO","Este viaje no está asignado a ti.");
        const r=recurso==="viajes" ? await registrarPosicion(pool,rider.carrierId,referencia,datos) : await posicionEnvio(pool,rider.carrierId,referencia,datos);
        if (r.guardada) await ubicarRepartidor(pool,rider.id,datos);
        return json(r);
      }
      if (metodo==="GET" && recurso==="soporte" && ruta.length===1) return json({casos:await casosPorOperador(pool,rider.carrierId)});
      if ((recurso==="viajes" || recurso==="envios") && referencia && accion==="chat" && ruta.length===3) {
        const tipo = recurso==="viajes" ? "pedido" : "envio";
        const obj = await resolverObjetivoChat(pool,{tipo,referencia,canal:"comprador_repartidor",rol:"repartidor",carrierId:rider.carrierId});
        if (metodo==="GET") return json({abierto:obj.abierto,mensajes:await listarMensajesChat(pool,tipo,obj.id,"comprador_repartidor"),rapidos:MENSAJES_RAPIDOS.repartidor});
        if (metodo==="POST") return json(await enviarMensajeChat(pool,{targetType:tipo,id:obj.id,abierto:obj.abierto,canal:"comprador_repartidor",rol:"repartidor",body:(await cuerpo(request)).mensaje}));
      }
      if (metodo==="POST" && recurso==="viajes" && ruta.length===2) return json(await actuarOperador(pool,rider.carrierId,referencia,await cuerpo(request),rider.id));
      if (metodo==="POST" && recurso==="envios" && ruta.length===2) return json(await actuarEnvio(pool,rider.carrierId,referencia,await cuerpo(request),rider.id));
      return json({error:"Esta acción es del despachador.",code:"SOLO_DESPACHADOR"},403);
    }

    // ---- Despachador del operador ----
    if (ruta.length===1 && metodo==="GET") {
      if (recurso==="viajes") { await barrerOfertas(pool,actual.id); return json(await viajesOperador(pool,actual.id)); }
      if (recurso==="envios") { await barrerOfertas(pool,actual.id); return json(await enviosOperador(pool,actual.id)); }
      if (recurso==="turno") return json(await turnoOperador(pool,actual.id));
      if (recurso==="repartidores") {
        await barrerOfertas(pool,actual.id);
        const reglas=await reglasOperador(pool,actual.id);
        return json({...(await listarRepartidores(pool,actual.id)),plazoS:reglas.plazoS,reglas});
      }
      if (recurso==="cuadre") return json(await cuadreDelDia(pool,actual.id,null,request.nextUrl.searchParams.get("fecha")));
      if (recurso==="liquidacion") return json(await liquidacionOperador(pool,actual.id,request.nextUrl.searchParams.get("fecha")));
      if (recurso==="soporte") return json({casos:await casosPorOperador(pool,actual.id)});
    }
    if ((recurso==="viajes" || recurso==="envios") && referencia && accion==="chat" && ruta.length===3) {
      const tipo = recurso==="viajes" ? "pedido" : "envio";
      const obj = await resolverObjetivoChat(pool,{tipo,referencia,canal:"comprador_repartidor",rol:"repartidor",carrierId:actual.id});
      if (metodo==="GET") return json({abierto:obj.abierto,mensajes:await listarMensajesChat(pool,tipo,obj.id,"comprador_repartidor"),rapidos:MENSAJES_RAPIDOS.repartidor});
      if (metodo==="POST") return json(await enviarMensajeChat(pool,{targetType:tipo,id:obj.id,abierto:obj.abierto,canal:"comprador_repartidor",rol:"repartidor",body:(await cuerpo(request)).mensaje}));
    }
    if (metodo==="POST" && recurso==="repartidores" && ruta.length===1) return json(await altaRepartidor(pool,actual.id,actual.login,await cuerpo(request)),201);
    if (metodo==="POST" && recurso==="repartidores" && ruta.length===2) return json(await accionRepartidor(pool,actual.id,actual.login,referencia,await cuerpo(request)));
    if (metodo==="POST" && recurso==="plazo" && ruta.length===1) return json(await ajustarPlazo(pool,actual.id,await cuerpo(request)));
    if (metodo==="POST" && recurso==="reglas" && ruta.length===1) return json(await ajustarReglas(pool,actual.id,await cuerpo(request)));
    if (metodo==="POST" && recurso==="cuadre" && ruta.length===1) return json(await cerrarCuadre(pool,actual.id,actual.login,await cuerpo(request)));
    if (metodo==="POST" && (recurso==="viajes" || recurso==="envios") && ruta.length===3 && accion==="asignar")
      return json(await asignarManual(pool,actual.id,actual.login,recurso==="viajes" ? "viaje" : "envio",referencia,await cuerpo(request)));
    if (metodo==="POST" && recurso==="viajes" && ruta.length===3 && accion==="posicion") {
      await limitePosicion();
      return json(await registrarPosicion(pool,actual.id,referencia,await cuerpo(request)));
    }
    // 028 · Disponible / no disponible (el operador recibe pedidos).
    if (metodo==="POST" && recurso==="turno" && ruta.length===1) return json(await cambiarTurno(pool,actual.id,await cuerpo(request)));
    // 027 · Envíos punto a punto.
    if (metodo==="POST" && recurso==="envios" && ruta.length===3 && accion==="posicion") {
      await limitePosicion();
      return json(await posicionEnvio(pool,actual.id,referencia,await cuerpo(request)));
    }
    if (metodo==="POST" && recurso==="envios" && ruta.length===2) return json(await actuarEnvio(pool,actual.id,referencia,await cuerpo(request)));
    if (metodo==="POST" && recurso==="viajes" && ruta.length===2) return json(await actuarOperador(pool,actual.id,referencia,await cuerpo(request)));
    return json({error:"Operación de despacho desconocida."},404);
  } catch(error) {
    if (error instanceof PurchaseError) return json({error:error.message,code:error.code},error.status);
    console.error("Operación del aliado no disponible.",error instanceof Error ? error.name : ""); if (env("DEPURAR")) console.error(error);
    return json({error:"El aliado no pudo completar esta operación."},503);
  }
}
export {atender as GET,atender as POST,atender as DELETE};
