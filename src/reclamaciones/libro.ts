import { MARCA, PREFIJO_REFERENCIA, REFERENCIA_PEDIDO } from '../marca';
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { ErrorGestion } from "../gestion/sesion";
import type { Personal } from "../gestion/modelo";
import { diaLima, diasHabilesRestantes, sumarDiasHabiles } from "../lib/dias-habiles";
import { conFranjaCorreoEnsayo } from "../piloto/ensayo-publico";
import { PROVEEDOR_PLATAFORMA } from "./plataforma";

export const PLAZO_DIAS_HABILES = 15;
export const AVISO_DIAS_HABILES = 3;
const huella = (v: string) => createHash("sha256").update(v).digest("hex");
// El enlace privado se deriva del intento (secreto del navegador) y de los datos: un reintento recupera el mismo enlace.
const tokenHoja = (intento: string, solicitud: string) => createHmac("sha256", "hoja:" + intento).update(solicitud).digest("base64url");

type Proveedor = { razonSocial: string; ruc: string | null; domicilio: string; nombreComercial: string };
export type Consumidor = {
  nombre: string; documentoTipo: "DNI" | "CE" | "Pasaporte"; documentoNumero: string; domicilio: string;
  telefono: string | null; email: string; menorDeEdad: boolean; apoderado: string | null;
};

function texto(valor: unknown, campo: string, max: number, min = 1) {
  if (typeof valor !== "string" || valor.trim().length < min || valor.trim().length > max) {
    throw new ErrorGestion(400, `Revisa ${campo} (${min} a ${max} caracteres).`);
  }
  return valor.trim();
}
function opcional(valor: unknown, campo: string, max: number) {
  return valor === undefined || valor === null || valor === "" ? null : texto(valor, campo, max);
}

export async function feriados(db: Pool | PoolClient) {
  return new Set((await db.query<{ dia: string }>("SELECT to_char(dia,'YYYY-MM-DD') AS dia FROM feriados")).rows.map(r => r.dia));
}

/** Proveedores a los que se puede dirigir una hoja: AYP (servicio de la plataforma) y cada comercio publicado. */
export async function proveedores(pool: Pool) {
  const { rows } = await pool.query(`SELECT m.slug, m.name AS nombre, m.legal_name AS "razonSocial", m.ruc,
      json_agg(json_build_object('id',b.id,'nombre',b.name,'direccion',b.address) ORDER BY b.id) AS sedes
    FROM merchants m JOIN branches b ON b.merchant_id=m.id WHERE m.published GROUP BY m.id ORDER BY m.name`);
  return { plataforma: PROVEEDOR_PLATAFORMA, comercios: rows };
}

function validarConsumidor(entrada: unknown): Consumidor {
  const c = (typeof entrada === "object" && entrada ? entrada : {}) as Record<string, unknown>;
  const documentoTipo = c.documentoTipo;
  if (documentoTipo !== "DNI" && documentoTipo !== "CE" && documentoTipo !== "Pasaporte") throw new ErrorGestion(400, "Elige el tipo de documento.");
  const documentoNumero = texto(c.documentoNumero, "el número de documento", 12, 6).toUpperCase();
  const patron = documentoTipo === "DNI" ? /^\d{8}$/ : /^[A-Z0-9]{6,12}$/;
  if (!patron.test(documentoNumero)) throw new ErrorGestion(400, documentoTipo === "DNI" ? "El DNI tiene 8 dígitos." : "Revisa el número de documento.");
  const email = texto(c.email, "el correo electrónico", 160, 5).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErrorGestion(400, "Escribe un correo electrónico válido para recibir la copia.");
  const menorDeEdad = c.menorDeEdad === true;
  const apoderado = menorDeEdad ? texto(c.apoderado, "el nombre del padre, madre o apoderado", 120, 3) : null;
  const telefono = opcional(c.telefono, "el teléfono", 20);
  if (telefono && !/^\+?[\d\s-]{6,20}$/.test(telefono)) throw new ErrorGestion(400, "Revisa el teléfono.");
  return {
    nombre: texto(c.nombre, "el nombre completo", 120, 3), documentoTipo, documentoNumero,
    domicilio: texto(c.domicilio, "el domicilio", 200, 5), telefono, email, menorDeEdad, apoderado,
  };
}

function textoHoja(h: { numero: string; fecha: string; venceEl: string; proveedor: Proveedor; tipo: string; consumidor: Consumidor;
  bienTipo: string; montoCentimos: number | null; descripcionBien: string; pedidoReferencia: string | null; detalle: string; pedido: string }) {
  const p = h.proveedor, c = h.consumidor;
  return [
    `HOJA DE RECLAMACIÓN N.° ${h.numero}`, `Fecha de registro: ${h.fecha}`, "",
    "1. PROVEEDOR", `${p.razonSocial} (${p.nombreComercial})`, `RUC: ${p.ruc ?? "por completar"}`, `Domicilio: ${p.domicilio}`, "",
    "2. IDENTIFICACIÓN DEL CONSUMIDOR RECLAMANTE", `Nombre: ${c.nombre}`, `Documento: ${c.documentoTipo} ${c.documentoNumero}`,
    `Domicilio: ${c.domicilio}`, `Teléfono: ${c.telefono ?? "—"}`, `Correo: ${c.email}`,
    c.menorDeEdad ? `Menor de edad. Padre, madre o apoderado: ${c.apoderado}` : "", "",
    "3. IDENTIFICACIÓN DEL BIEN CONTRATADO", `Tipo: ${h.bienTipo}`, `Monto reclamado: ${h.montoCentimos == null ? "—" : "S/ " + (h.montoCentimos / 100).toFixed(2)}`,
    `Descripción: ${h.descripcionBien}`, h.pedidoReferencia ? `Pedido: ${h.pedidoReferencia}` : "", "",
    `4. DETALLE DE LA ${h.tipo === "reclamo" ? "RECLAMACIÓN (RECLAMO)" : "RECLAMACIÓN (QUEJA)"}`, h.detalle, "", "Pedido del consumidor:", h.pedido, "",
    `El proveedor debe responder en un plazo de ${PLAZO_DIAS_HABILES} días hábiles improrrogables, a más tardar el ${h.venceEl}.`,
    "La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.",
    "RECLAMO: disconformidad relacionada a los productos o servicios. QUEJA: disconformidad no relacionada a los productos o servicios, o malestar o descontento respecto a la atención al público.",
  ].filter((linea, i, todas) => linea !== "" || todas[i - 1] !== "").join("\n");
}

/** Registra una hoja con correlativo sin huecos, plazo de 15 días hábiles y copia al consumidor (bandeja simulada). */
export async function registrarReclamacion(pool: Pool, datos: Record<string, unknown>) {
  const intento = typeof datos.intento === "string" ? datos.intento : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(intento)) throw new ErrorGestion(400, "Falta el identificador del envío.");
  if (datos.declaracion !== true) throw new ErrorGestion(400, "Confirma que los datos son verdaderos para registrar la hoja.");
  const tipo = datos.tipo;
  if (tipo !== "reclamo" && tipo !== "queja") throw new ErrorGestion(400, "Elige si es un reclamo o una queja.");
  const bienTipo = datos.bienTipo;
  if (bienTipo !== "producto" && bienTipo !== "servicio") throw new ErrorGestion(400, "Indica si se trata de un producto o un servicio.");
  const consumidor = validarConsumidor(datos.consumidor);
  let montoCentimos: number | null = null;
  if (datos.montoCentimos !== undefined && datos.montoCentimos !== null) {
    if (typeof datos.montoCentimos !== "number" || !Number.isSafeInteger(datos.montoCentimos) || datos.montoCentimos < 0 || datos.montoCentimos > 100_000_00) {
      throw new ErrorGestion(400, "Revisa el monto reclamado.");
    }
    montoCentimos = datos.montoCentimos;
  }
  const descripcionBien = texto(datos.descripcionBien, "la descripción del producto o servicio", 500, 3);
  const pedidoReferencia = opcional(datos.pedidoReferencia, "la referencia del pedido", 40);
  if (pedidoReferencia && !REFERENCIA_PEDIDO.test(pedidoReferencia)) throw new ErrorGestion(400, `La referencia del pedido empieza con ${PREFIJO_REFERENCIA}- (o AYP- en pedidos anteriores).`);
  const detalle = texto(datos.detalle, "el detalle", 3000, 10);
  const pedido = texto(datos.pedido, "lo que solicitas al proveedor", 1000, 5);
  const destino = datos.proveedor;
  if (typeof destino !== "string" || destino.length > 60) throw new ErrorGestion(400, "Elige a quién diriges la hoja.");
  const sedeElegida = opcional(datos.sede, "la sede", 40);
  const solicitud = huella(JSON.stringify([destino, sedeElegida, tipo, consumidor, bienTipo, montoCentimos, descripcionBien, pedidoReferencia, detalle, pedido]));

  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(hashtext('reclamacion'), hashtext($1))", [intento]);
    const previo = (await db.query("SELECT numero, request_hash, to_char(vence_el,'YYYY-MM-DD') AS vence FROM complaints WHERE attempt=$1", [intento])).rows[0];
    if (previo) {
      if (previo.request_hash !== solicitud) throw new ErrorGestion(409, "Este envío ya se registró con otros datos.", "INTENTO_REUTILIZADO");
      await db.query("ROLLBACK");
      return { numero: previo.numero, venceEl: previo.vence, repetido: true, token: tokenHoja(intento, solicitud) };
    }
    let provider = "AYP", merchantId: string | null = null, branchId: string | null = null;
    let proveedor: Proveedor = { ...PROVEEDOR_PLATAFORMA };
    if (destino !== "AYP") {
      const { rows } = await db.query(`SELECT m.id, m.name, m.legal_name, m.ruc, b.id AS sede, b.address FROM merchants m
        JOIN branches b ON b.merchant_id=m.id WHERE m.slug=$1 AND m.published AND ($2::text IS NULL OR b.id=$2) ORDER BY b.id LIMIT 1`, [destino, sedeElegida]);
      if (!rows[0]) throw new ErrorGestion(404, "No encontramos ese comercio o sede.");
      provider = merchantId = rows[0].id; branchId = rows[0].sede;
      proveedor = { razonSocial: rows[0].legal_name ?? rows[0].name, ruc: rows[0].ruc, domicilio: rows[0].address, nombreComercial: rows[0].name };
    }
    const hoy = diaLima();
    const anio = Number(hoy.slice(0, 4));
    const { rows: [{ ultimo }] } = await db.query(`INSERT INTO complaint_counters(provider,anio,ultimo) VALUES($1,$2,1)
      ON CONFLICT (provider,anio) DO UPDATE SET ultimo = complaint_counters.ultimo + 1 RETURNING ultimo`, [provider, anio]);
    // 027 · La plataforma conserva su código interno "AYP" (y su correlativo anual) pero numera con el prefijo de la marca.
    const numero = `${provider === "AYP" ? PREFIJO_REFERENCIA : provider}-${String(ultimo).padStart(6, "0")}-${anio}`;
    const venceEl = sumarDiasHabiles(hoy, PLAZO_DIAS_HABILES, await feriados(db));
    const token = tokenHoja(intento, solicitud);
    await db.query(`INSERT INTO complaints(id,provider,merchant_id,branch_id,numero,anio,correlativo,proveedor,tipo,consumidor,bien_tipo,monto_cents,
        descripcion_bien,order_reference,detalle,pedido,vence_el,conservar_hasta,tracking_hash,attempt,request_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,($18::date + interval '2 years')::date,$19,$20,$21)`,
    [randomUUID(), provider, merchantId, branchId, numero, anio, ultimo, JSON.stringify(proveedor), tipo, JSON.stringify(consumidor), bienTipo,
      montoCentimos, descripcionBien, pedidoReferencia?.toUpperCase() ?? null, detalle, pedido, venceEl, hoy, huella(token), intento, solicitud]);
    const cuerpo = conFranjaCorreoEnsayo(textoHoja({ numero, fecha: hoy, venceEl, proveedor, tipo, consumidor, bienTipo, montoCentimos, descripcionBien, pedidoReferencia, detalle, pedido }));
    await db.query("INSERT INTO correo_simulado(destinatario,asunto,cuerpo,referencia) VALUES($1,$2,$3,$4)",
      [consumidor.email, `Copia de tu hoja de reclamación ${numero}`, cuerpo, numero]);
    await db.query("COMMIT");
    return { numero, venceEl, repetido: false, token };
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

const columnasHoja = `numero, tipo, proveedor, consumidor, bien_tipo AS "bienTipo", monto_cents AS "montoCentimos",
  descripcion_bien AS "descripcionBien", order_reference AS "pedidoReferencia", detalle, pedido,
  to_char(created_at AT TIME ZONE 'America/Lima','YYYY-MM-DD HH24:MI') AS "registradaEl", to_char(vence_el,'YYYY-MM-DD') AS "venceEl",
  respuesta, to_char(respondido_en AT TIME ZONE 'America/Lima','YYYY-MM-DD HH24:MI') AS "respondidaEl", branch_id AS sede`;

export async function hojaPorToken(pool: Pool, token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) throw new ErrorGestion(404, "Hoja no encontrada.");
  const { rows } = await pool.query(`SELECT ${columnasHoja} FROM complaints WHERE tracking_hash=$1`, [huella(token)]);
  if (!rows[0]) throw new ErrorGestion(404, "Hoja no encontrada.");
  return rows[0];
}

async function listar(pool: Pool, provider: string) {
  const { rows } = await pool.query(`SELECT ${columnasHoja} FROM complaints WHERE provider=$1
    ORDER BY (respuesta IS NULL) DESC, vence_el, numero`, [provider]);
  const festivos = await feriados(pool);
  const hoy = diaLima();
  const hojas = rows.map(h => {
    const restantes = h.respuesta ? null : diasHabilesRestantes(hoy, h.venceEl, festivos);
    const estado = h.respuesta ? "respondida" : restantes! < 0 ? "vencida" : restantes! <= AVISO_DIAS_HABILES ? "por vencer" : "pendiente";
    return { ...h, diasHabilesRestantes: restantes, estado };
  });
  return { hojas, alertas: hojas.filter(h => h.estado === "vencida" || h.estado === "por vencer").length };
}

function puedeAtender(personal: Personal) {
  if (personal.rol === "cocina") throw new ErrorGestion(403, "Tu rol no tiene acceso al Libro de Reclamaciones.");
}

export async function reclamacionesComercio(pool: Pool, personal: Personal) {
  puedeAtender(personal);
  return listar(pool, personal.comercio);
}
export const reclamacionesPlataforma = (pool: Pool) => listar(pool, "AYP");

async function responder(pool: Pool, provider: string, numero: string, actor: string, datos: Record<string, unknown>) {
  const respuesta = texto(datos.respuesta, "la respuesta", 3000, 10);
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const { rows: [h] } = await db.query(`SELECT numero, consumidor, respuesta FROM complaints WHERE provider=$1 AND numero=$2 FOR UPDATE`, [provider, numero]);
    if (!h) throw new ErrorGestion(404, "Hoja no encontrada para este proveedor.");
    if (h.respuesta) throw new ErrorGestion(409, "Esta hoja ya fue respondida.", "YA_RESPONDIDA");
    await db.query("UPDATE complaints SET respuesta=$3, respondido_en=now(), respondido_por=$4 WHERE provider=$1 AND numero=$2", [provider, numero, respuesta, actor]);
    await db.query("INSERT INTO correo_simulado(destinatario,asunto,cuerpo,referencia) VALUES($1,$2,$3,$4)",
      [h.consumidor.email, `Respuesta a tu hoja de reclamación ${numero}`, `Respuesta del proveedor a la hoja ${numero}:\n\n${respuesta}`, numero]);
    await db.query("COMMIT");
    return { numero, respondida: true };
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

export async function responderComercio(pool: Pool, personal: Personal, numero: string, datos: Record<string, unknown>) {
  puedeAtender(personal);
  return responder(pool, personal.comercio, numero, personal.login, datos);
}
export const responderPlataforma = (pool: Pool, admin: string, numero: string, datos: Record<string, unknown>) =>
  responder(pool, "AYP", numero, admin, datos);

/** Elimina solo las hojas cuyo plazo de conservación terminó; la base impide borrar antes. */
export async function depurarConservacion(pool: Pool) {
  const { rowCount } = await pool.query("DELETE FROM complaints WHERE conservar_hasta < current_date");
  return { eliminadas: rowCount ?? 0 };
}

export async function bandejaSimulada(pool: Pool, limite = 50) {
  const { rows } = await pool.query(`SELECT id::text, destinatario, asunto, cuerpo, referencia, creado_en AS "creadoEn"
    FROM correo_simulado ORDER BY correo_simulado.id DESC LIMIT $1`, [limite]);
  return { correos: rows };
}
