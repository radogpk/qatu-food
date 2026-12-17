import pg from "pg";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { localConnection } from "./db.mjs";

function texto(valor, campo) {
  if (typeof valor !== "string" || !valor.trim()) throw new Error("Falta " + campo + ".");
  return valor.trim();
}
function dia(valor) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor) ||
      new Date(valor+"T12:00:00Z").toJSON()?.slice(0,10) !== valor) throw new Error("La fecha debe ser válida y tener formato AAAA-MM-DD.");
  return valor;
}
function instante(valor) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(valor) ||
      !Number.isFinite(Date.parse(valor))) throw new Error("Incluye fecha, hora y zona horaria en la observación.");
  dia(valor.slice(0,10));
  return Date.parse(valor);
}
function alcance(datos) {
  const desde=dia(datos.desde), hasta=dia(datos.hasta);
  const sedes=Array.isArray(datos.sedes) ? datos.sedes : String(datos.sedes ?? "").split(",");
  if (desde > hasta || !sedes.length) throw new Error("Revisa el intervalo y las sedes.");
  return {desde,hasta,sedes:[...new Set(sedes.map(s=>texto(s,"sede")))].sort(),
    operador:texto(datos.operador,"operador"),zona:texto(datos.zona,"zona"),franja:datos.franja ? texto(datos.franja,"franja") : null};
}
function unaVez(vistos, clave) {
  if (vistos.has(clave)) throw new Error("Observación o comprobante duplicado: "+clave);
  vistos.add(clave);
}
function proporcion(numerador, denominador, completa) {
  return { numerador, denominadorObservado:denominador, estado:!completa ? "observación incompleta" : !denominador ? "sin denominador" : "evaluable en ensayo",
    porcentaje:completa && denominador ? Math.round(10000*numerador/denominador)/100 : null };
}
function registros(seccion) {
  if (!seccion) return [];
  if (typeof seccion.coberturaCompleta !== "boolean" || !Array.isArray(seccion.registros)) throw new Error("Revisa coberturaCompleta y registros.");
  texto(seccion.fuente,"la fuente del registro de campo");
  return seccion.registros;
}

export async function evaluar(db, parametros, observaciones) {
  const filtro=alcance(parametros);
  if (observaciones && (observaciones.version !== 1 || JSON.stringify(alcance(observaciones.alcance ?? {})) !== JSON.stringify(filtro)))
    throw new Error("El alcance del archivo de observaciones no coincide con el corte.");
  const {desde,hasta,sedes,operador,zona,franja}=filtro;
  const corte=(await db.query("SELECT (($1::date+1)::timestamp AT TIME ZONE 'America/Lima') AS instante", [hasta])).rows[0].instante;
  if (corte.getTime() > Date.now()) throw new Error("Elige un periodo ya concluido en Lima.");
  const sedesValidas=(await db.query("SELECT id,merchant_id FROM branches WHERE id=ANY($1::text[])",[sedes])).rows;
  if (sedesValidas.length !== sedes.length) throw new Error("Revisa las sedes del corredor.");
  if (!(await db.query("SELECT 1 FROM delivery_carriers WHERE id=$1",[operador])).rowCount) throw new Error("Revisa el identificador del operador.");
  const comercios=new Set(sedesValidas.map(s=>s.merchant_id));
  const {rows: viajes}=await db.query(`
    SELECT o.reference, o.branch_id, to_char(t.service_date,'YYYY-MM-DD') AS dia, t.created_at,
           min(e.created_at) FILTER (WHERE e.state='aceptado') AS aceptado,
           min(e.created_at) FILTER (WHERE e.state='entregado') AS entregado,
           min(e.created_at) FILTER (WHERE e.state='rechazado') AS rechazado
      FROM delivery_trips t JOIN orders o ON o.id=t.order_id
      LEFT JOIN delivery_events e ON e.order_id=t.order_id AND e.created_at < $7
     WHERE t.service_date BETWEEN $1::date AND $2::date AND o.branch_id=ANY($3::text[])
       AND t.carrier_id=$4 AND t.zone=$5 AND ($6::text IS NULL OR t.slot=$6) AND t.created_at < $7
     GROUP BY o.reference,o.branch_id,t.order_id`,[desde,hasta,sedes,operador,zona,franja,corte]);
  const porRef=new Map(viajes.map(v=>[v.reference,v]));
  const aceptados=viajes.filter(v=>v.aceptado), entregados=aceptados.filter(v=>v.entregado);
  const plazos=new Map();
  if (observaciones?.plazos && !Array.isArray(observaciones.plazos)) throw new Error("Se esperaba una lista de plazos.");
  for (const p of observaciones?.plazos ?? []) {
    texto(p.fuente,"fuente del plazo");
    if (!porRef.has(p.referencia) || plazos.has(p.referencia)) throw new Error("Plazo duplicado o de otro alcance: "+p.referencia);
    const inicio=instante(p.inicio), fin=instante(p.fin), pactado=instante(p.pactadoEn);
    // Una ventana acordada después del resultado podría alterar artificialmente la puntualidad.
    const v=porRef.get(p.referencia);
    if (inicio>fin || pactado>fin || pactado>=corte.getTime() || (v.entregado && pactado>v.entregado.getTime()))
      throw new Error("La evidencia del plazo debe preceder al resultado y al fin de la ventana.");
    plazos.set(p.referencia,{inicio,fin});
  }
  const faltanPlazos=aceptados.filter(v=>!plazos.has(v.reference)).length;
  const vencidos=aceptados.filter(v=>plazos.has(v.reference) && plazos.get(v.reference).fin < corte.getTime());
  const completados=vencidos.filter(v=>v.entregado);
  const puntuales=completados.filter(v=>{ const p=plazos.get(v.reference), hora=v.entregado.getTime(); return p.inicio<=hora && hora<=p.fin; });

  const externos=new Set(), marcados=new Set();
  const obsSolicitudes=observaciones?.solicitudes;
  let faltas=0;
  for (const s of registros(obsSolicitudes)) {
    const ref=texto(s.referencia,"referencia de la solicitud");
    unaVez(marcados,ref);
    texto(s.fuente,"fuente de la solicitud");
    if (!sedes.includes(s.sede) || dia(s.fechaServicio)<desde || s.fechaServicio>hasta || instante(s.recibidaEn)>=corte.getTime() ||
        !["sin_cupo","otra"].includes(s.resultado)) throw new Error("Solicitud de campo fuera del alcance.");
    const existente=porRef.get(ref);
    if (existente) {
      if (existente.branch_id!==s.sede || existente.dia!==s.fechaServicio ||
          (s.resultado==="sin_cupo" && (!existente.rechazado || existente.aceptado)))
        throw new Error("La solicitud contradice el registro del operador.");
    } else {
      // Una referencia de otra fecha, sede o de recojo no puede entrar como observación externa.
      if ((await db.query("SELECT 1 FROM orders WHERE reference=$1",[ref])).rowCount) throw new Error("La referencia pertenece a otro alcance.");
      externos.add(ref);
    }
    if (s.resultado==="sin_cupo") faltas++;
  }
  const elegibles=new Set(), renovados=new Set(), vencimientos=new Set(), recibos=new Set();
  const obsRenovaciones=observaciones?.renovaciones;
  const incidencias=[];
  let recibosNoVerificados=0;
  for (const v of registros(obsRenovaciones)) {
    texto(v.fuente,"fuente del vencimiento");
    if (!comercios.has(v.comercio) || dia(v.vencimiento)<desde || v.vencimiento>hasta ||
        !Number.isSafeInteger(v.precioCentimos) || v.precioCentimos<=0) throw new Error("Vencimiento o precio pactado inválido.");
    unaVez(vencimientos,v.comercio+"/"+v.vencimiento);
    elegibles.add(v.comercio);
    if (!v.comprobante) continue;
    unaVez(recibos,texto(v.comprobante,"referencia de comprobante"));
    const {rows:[original]}=await db.query(`SELECT c.centimos, c.comercio,c.concepto,c.revierte,
      EXISTS(SELECT 1 FROM caja_plataforma r WHERE r.revierte=c.referencia AND r.fecha<=$2::date) AS revertido
      FROM caja_plataforma c WHERE c.referencia=$1 AND c.fecha<=$2::date`,[v.comprobante,hasta]);
    if (!original || original.comercio!==v.comercio || original.concepto!=="renovacion" || original.revierte) {
      recibosNoVerificados++;
      incidencias.push({comercio:v.comercio,comprobante:v.comprobante,motivo:"Referencia sin comprobante original de renovación de este comercio al corte."});
    } else if (original.revertido || original.centimos!==v.precioCentimos) {
      incidencias.push({comercio:v.comercio,comprobante:v.comprobante,motivo:original.revertido ? "Cobro revertido al corte." : "Importe distinto del precio pactado."});
    } else renovados.add(v.comercio);
  }
  const {rows:actividad}=await db.query(`WITH semanas AS (
      SELECT generate_series(date_trunc('week',$1::date::timestamp),$2::date::timestamp,interval '7 days')::date AS lunes
    ), completados AS (
      SELECT o.branch_id, (l.created_at AT TIME ZONE 'America/Lima')::date AS dia
        FROM orders o JOIN ledger l ON l.order_id=o.id AND l.kind='pago' WHERE o.status='recogido' AND o.branch_id=ANY($3::text[])
      UNION ALL SELECT sede,(entregado_en AT TIME ZONE 'America/Lima')::date FROM entregas_para_liquidar WHERE sede=ANY($3::text[])
    )
    SELECT to_char(s.lunes,'YYYY-MM-DD') AS lunes, count(b.id)::int AS pedidos,count(DISTINCT b.merchant_id)::int AS "comerciosActivos"
      FROM semanas s LEFT JOIN completados c ON c.dia BETWEEN greatest(s.lunes,$1::date) AND least(s.lunes+6,$2::date)
      LEFT JOIN branches b ON b.id=c.branch_id GROUP BY s.lunes ORDER BY s.lunes`,[desde,hasta,sedes]);
  return { entorno:"Ensayo local", decisionExpansion:"Pendiente de evidencia comercial y operativa real", alcance:filtro,
    corteExclusivoUTC:corte.toISOString(), actividadSemanalDeSedesSeleccionadas:actividad,
    evidenciaDeCampo:{plazosObservados:plazos.size, fuenteSolicitudes:obsSolicitudes?.fuente ?? null, fuenteRenovaciones:obsRenovaciones?.fuente ?? null},
    reparto:{solicitudesRegistradas:viajes.length,aceptadasAlCorte:aceptados.length,entregadasDeLasAceptadasAlCorte:entregados.length,
      aceptadasSinPlazoVerificable:faltanPlazos, aceptadasConPlazoAunVigente:aceptados.length-faltanPlazos-vencidos.length,
      cumplimiento:proporcion(completados.length,vencidos.length,!faltanPlazos),
      puntualidad:proporcion(puntuales.length,completados.length,!faltanPlazos),
      faltaDeCupo:proporcion(faltas,viajes.length+externos.size,obsSolicitudes?.coberturaCompleta===true),
      solicitudesAdicionalesDeCampo:externos.size},
    renovacion:{...proporcion(renovados.size,elegibles.size,obsRenovaciones?.coberturaCompleta===true && !recibosNoVerificados),
      vencimientosObservados:vencimientos.size,comprobantesSinConciliar:incidencias} };
}

async function main() {
  const {values}=parseArgs({options:Object.fromEntries(["desde","hasta","sedes","operador","zona","franja","observaciones"].map(k=>[k,{type:"string"}]))});
  const archivo=values.observaciones;
  const obs=archivo ? JSON.parse(await readFile(archivo,"utf8")) : null;
  const db=new pg.Client({connectionString:localConnection().href});
  await db.connect();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const informe=await evaluar(db,values,obs);
    await db.query("COMMIT"); console.log(JSON.stringify(informe,null,2));
  } finally { await db.end(); }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  main().catch(error=>{ console.error(error.message); process.exitCode=1; });
}
