import { createHash, randomBytes } from "node:crypto";
import { exigirEfectivoPermitido } from "../despacho/efectivo.ts";
import type { Pool, PoolClient } from "pg";
import { PurchaseError, object, texto, transaction } from "../compra-servidor/validacion.ts";
import { leerPunto } from "../despacho/distancia.ts";
import { ofrecer, retirarOfertas } from "../despacho/asignacion.ts";
import { recorridoM, type Punto } from "../lib/geo.ts";
import { calcularRuta, estimarEntregaMin } from "../mapa/rutas.ts";
import { PREFIJO_REFERENCIA } from "../marca.ts";

// 027 · Envíos punto a punto con el aliado de reparto. El precio sale de la distancia por calles estimada entre el
// origen y el destino con las tarifas PROVISIONALES de /admin. El remitente paga al aliado al recoger; el aliado
// conserva su parte y rinde el resto, que entra a la caja de la plataforma al liquidar.

type Base = Pool | PoolClient;
export const TAMANOS = {
  pequeno: { nombre: "Pequeño", detalle: "Cabe en una mano · hasta 2 kg" },
  mediano: { nombre: "Mediano", detalle: "Caja de zapatos · hasta 5 kg" },
  grande: { nombre: "Grande", detalle: "Cabe en la mochila del repartidor · hasta 10 kg" },
} as const;
export type Tamano = keyof typeof TAMANOS;
export const PROHIBIDOS = [
  "Dinero en efectivo, joyas o valores",
  "Armas, municiones o explosivos",
  "Combustibles, gas o productos inflamables",
  "Drogas o medicamentos controlados",
  "Animales vivos",
  "Bebidas alcohólicas para menores de edad",
  "Objetos de más de 10 kg o que no quepan en la mochila",
];
// Palabras que bloquean la solicitud aunque se haya aceptado la declaración (la revisión final es del aliado).
const PALABRAS_PROHIBIDAS = /\b(armas?|pistolas?|revolver|munici[oó]n|balas?|explosiv\w*|p[oó]lvora|dinamita|gasolina|kerosene|balones? de gas|drogas?|marihuana|coca[ií]na|dinero|efectivo|billetes|joyas?|animal(es)? vivos?|mascota viva)\b/i;

export type Tarifa = {
  carrierId: string | null; activa: boolean; provisional: boolean; baseCentimos: number; incluidosM: number; porKmCentimos: number;
  minimoCentimos: number; maxM: number; medianoCentimos: number; grandeCentimos: number; aliadoBps: number;
  actualizadoPor: string; actualizadoEn: string;
};
export type Desglose = { distanciaM: number; baseCentimos: number; incluidosM: number; kmAdicionales: number; porKmCentimos: number;
  tamano: Tamano; recargoTamanoCentimos: number; minimoCentimos: number; totalCentimos: number; aliadoCentimos: number; provisional: boolean };

const huella = (s: string) => createHash("sha256").update(s).digest("hex");

export async function leerTarifa(base: Base, bloquear = false): Promise<Tarifa> {
  const { rows: [t] } = await base.query(`SELECT carrier_id AS "carrierId", active AS activa, provisional, base_cents AS "baseCentimos",
      included_m AS "incluidosM", per_km_cents AS "porKmCentimos", min_cents AS "minimoCentimos", max_m AS "maxM",
      medium_cents AS "medianoCentimos", large_cents AS "grandeCentimos", carrier_bps AS "aliadoBps",
      updated_by AS "actualizadoPor", updated_at AS "actualizadoEn" FROM parcel_rates WHERE id=1 ${bloquear ? "FOR SHARE" : ""}`);
  if (!t) throw new PurchaseError(503, "ENVIOS_NO_CONFIGURADOS", "Envíos aún no está configurado.");
  return t;
}

/** Precio por distancia: base con metros incluidos, km adicionales redondeados hacia arriba, recargo por tamaño y mínimo. */
export function precioEnvio(t: Tarifa, distanciaM: number, tamano: Tamano): Desglose {
  const kmAdicionales = Math.ceil(Math.max(0, distanciaM - t.incluidosM) / 1000);
  const recargoTamanoCentimos = tamano === "grande" ? t.grandeCentimos : tamano === "mediano" ? t.medianoCentimos : 0;
  const totalCentimos = Math.max(t.minimoCentimos, t.baseCentimos + kmAdicionales * t.porKmCentimos + recargoTamanoCentimos, 1);
  return { distanciaM, baseCentimos: t.baseCentimos, incluidosM: t.incluidosM, kmAdicionales, porKmCentimos: t.porKmCentimos,
    tamano, recargoTamanoCentimos, minimoCentimos: t.minimoCentimos, totalCentimos,
    aliadoCentimos: Math.round(totalCentimos * t.aliadoBps / 10_000), provisional: t.provisional };
}

function punto(valor: unknown, que: string): Punto {
  const p = leerPunto(valor);
  if (!p) throw new PurchaseError(400, "UBICACION_REQUERIDA", `Marca ${que} en el croquis o usa tu ubicación.`);
  return p;
}
function tamano(valor: unknown): Tamano {
  if (typeof valor !== "string" || !(valor in TAMANOS)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige el tamaño del paquete.");
  return valor as Tamano;
}

async function cotizar(base: Base, datos: Record<string, unknown>, bloquear = false) {
  const t = await leerTarifa(base, bloquear);
  if (!t.activa) throw new PurchaseError(409, "ENVIOS_PAUSADOS", "Envíos está pausado por ahora. Vuelve a intentarlo más tarde.");
  const origen = punto(datos.origen, "el punto de recojo"), destino = punto(datos.destino, "el punto de entrega");
  const ruta = calcularRuta(origen, destino);
  const distanciaM = ruta.distanciaM;
  if (distanciaM < 100) throw new PurchaseError(400, "MUY_CERCA", "El origen y el destino están demasiado cerca.");
  if (distanciaM > t.maxM)
    throw new PurchaseError(409, "FUERA_DE_ALCANCE", `El recorrido estimado supera el máximo de ${(t.maxM / 1000).toLocaleString("es-PE")} km.`);
  return { tarifa: t, origen, destino, ruta, desglose: precioEnvio(t, distanciaM, tamano(datos.tamano)) };
}

/** Cotización pública (sin datos personales). */
export async function cotizarEnvio(pool: Pool, entrada: unknown) {
  const { ruta, desglose } = await cotizar(pool, object(entrada));
  const { aliadoCentimos: _parteAliado, ...publico } = desglose;
  void _parteAliado;
  return { ...publico, duracionMin: ruta.duracionMin, polilinea: ruta.polilinea };
}

/** Tarifas públicas para mostrar antes de cotizar. */
export async function condicionesEnvio(pool: Pool) {
  const t = await leerTarifa(pool);
  // 028 · Hay repartidor si el aliado de la tarifa (o alguno, si no hay uno fijo) está activo y en turno.
  const enTurno = (await pool.query("SELECT 1 FROM delivery_carriers WHERE active AND on_shift AND ($1::text IS NULL OR id=$1)", [t.carrierId ?? null])).rowCount! > 0;
  return { activa: t.activa, enTurno, provisional: t.provisional, baseCentimos: t.baseCentimos, incluidosM: t.incluidosM, porKmCentimos: t.porKmCentimos,
    minimoCentimos: t.minimoCentimos, maxM: t.maxM, tamanos: Object.entries(TAMANOS).map(([clave, v]) => ({ clave, ...v,
      recargoCentimos: clave === "grande" ? t.grandeCentimos : clave === "mediano" ? t.medianoCentimos : 0 })),
    prohibidos: PROHIBIDOS, mediosPago: ["efectivo", "yape", "plin"] };
}

export async function solicitarEnvio(pool: Pool, entrada: unknown) {
  const datos = object(entrada);
  const intento = texto(datos.intento, "el identificador de intento", 128);
  if (intento.length < 8) throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa el identificador de intento.");
  const remitente = texto(datos.remitente, "tu nombre", 80), contactoRemitente = texto(datos.contactoRemitente, "tu teléfono", 40);
  const destinatario = texto(datos.destinatario, "el nombre de quien recibe", 80), contactoDestinatario = texto(datos.contactoDestinatario, "el teléfono de quien recibe", 40);
  const dirOrigen = texto(datos.direccionOrigen, "la dirección de recojo", 240), dirDestino = texto(datos.direccionDestino, "la dirección de entrega", 240);
  const descripcion = texto(datos.descripcion, "qué envías", 160);
  for (const [v, que] of [[remitente, "tu nombre"], [destinatario, "el nombre de quien recibe"]] as const) if (v.length < 2) throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa " + que + ".");
  for (const [v, que] of [[contactoRemitente, "tu teléfono"], [contactoDestinatario, "el teléfono de quien recibe"]] as const)
    if (!/^[+\d][\d\s-]{5,39}$/.test(v)) throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa " + que + ".");
  if (dirOrigen.length < 4 || dirDestino.length < 4 || descripcion.length < 3) throw new PurchaseError(400, "DATOS_INVALIDOS", "Completa las direcciones y qué envías.");
  if (datos.declaraPermitido !== true)
    throw new PurchaseError(400, "DECLARACION_REQUERIDA", "Confirma que el paquete no contiene artículos prohibidos.");
  if (PALABRAS_PROHIBIDAS.test(descripcion))
    throw new PurchaseError(400, "ARTICULO_PROHIBIDO", "Ese contenido no se puede enviar con Envíos. Revisa la lista de artículos prohibidos.");
  const medio = datos.medioPago ?? "efectivo";
  if (medio !== "efectivo" && medio !== "yape" && medio !== "plin") throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige efectivo, Yape o Plin.");
  const pagaCon = datos.pagaConCentimos == null || datos.pagaConCentimos === "" ? null : Number(datos.pagaConCentimos);
  if (pagaCon !== null && (medio !== "efectivo" || !Number.isInteger(pagaCon) || pagaCon <= 0 || pagaCon > 100_000))
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa con cuánto pagas.");

  return transaction(pool, async client => {
    const previo = (await client.query("SELECT reference, fee_cents FROM parcels WHERE attempt=$1", [intento])).rows[0];
    if (previo) throw new PurchaseError(409, "INTENTO_USADO", "Esta solicitud ya se registró. Revisa el seguimiento que recibiste.");
    const { tarifa, origen, destino, desglose } = await cotizar(client, datos, true);
    if (datos.totalCentimos !== undefined && datos.totalCentimos !== desglose.totalCentimos)
      throw new PurchaseError(409, "TARIFA_CAMBIO", "La tarifa cambió. Revisa el precio antes de confirmar.", { totalCentimos: desglose.totalCentimos });
    if (pagaCon !== null && pagaCon < desglose.totalCentimos) throw new PurchaseError(400, "PAGO_INSUFICIENTE", "El monto con el que pagas no alcanza.");
    const aliado = tarifa.carrierId
      ? (await client.query("SELECT id FROM delivery_carriers WHERE id=$1 AND active AND on_shift", [tarifa.carrierId])).rows[0]
      : (await client.query("SELECT id FROM delivery_carriers WHERE active AND on_shift ORDER BY id LIMIT 1")).rows[0];
    if (!aliado) throw new PurchaseError(503, "SIN_ALIADO", "No hay repartidores en turno para Envíos. Vuelve a intentarlo en un rato.");
    await exigirEfectivoPermitido(client, aliado.id, medio as string); // 030
    const referencia = `${PREFIJO_REFERENCIA}-E${randomBytes(5).toString("hex").toUpperCase()}`;
    const token = randomBytes(32).toString("hex");
    const { aliadoCentimos, ...detalle } = desglose;
    const { rows: [fila] } = await client.query(`INSERT INTO parcels(reference,tracking_hash,attempt,carrier_id,sender_name,sender_contact,origin_address,
        origin_lat,origin_lng,recipient_name,recipient_contact,dest_address,dest_lat,dest_lng,description,size,distance_m,fee_cents,carrier_cents,
        fee_detail,provisional,payment_method,cash_tendered_cents)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING id`,
      [referencia, huella(token), intento, aliado.id, remitente, contactoRemitente, dirOrigen, origen.lat, origen.lng, destinatario, contactoDestinatario,
        dirDestino, destino.lat, destino.lng, descripcion, desglose.tamano, desglose.distanciaM, desglose.totalCentimos, aliadoCentimos,
        JSON.stringify(detalle), desglose.provisional, medio, pagaCon]);
    await client.query("INSERT INTO parcel_events(parcel_id,state,actor) VALUES($1,'solicitado','remitente')", [fila.id]);
    await ofrecer(client, { tipo: "envio", id: fila.id }); // 029
    return { referencia, seguimiento: token, totalCentimos: desglose.totalCentimos, medioPago: medio, provisional: desglose.provisional };
  });
}

const ESTADO_PUBLICO = `p.reference AS referencia, p.state AS estado, p.description AS descripcion, p.size AS tamano,
  p.origin_address AS "direccionOrigen", p.dest_address AS "direccionDestino", p.recipient_name AS destinatario,
  p.distance_m AS "distanciaM", p.fee_cents AS "totalCentimos", p.fee_detail AS desglose, p.provisional,
  p.payment_method AS "medioPago", p.cash_tendered_cents AS "pagaConCentimos", p.reason AS motivo,
  p.created_at AS "creadoEn", p.picked_up_at AS "recogidoEn", p.delivered_at AS "entregadoEn"`;

export async function seguirEnvio(pool: Pool, token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) throw new PurchaseError(404, "ENVIO_DESCONOCIDO", "No se encontró este envío.");
  const { rows: [e] } = await pool.query(`SELECT ${ESTADO_PUBLICO}, p.id,
      p.origin_lat::float8 AS "origenLat", p.origin_lng::float8 AS "origenLng", p.dest_lat::float8 AS "destinoLat", p.dest_lng::float8 AS "destinoLng"
    FROM parcels p WHERE p.tracking_hash=$1`, [huella(token)]);
  if (!e) throw new PurchaseError(404, "ENVIO_DESCONOCIDO", "No se encontró este envío.");
  const { id, origenLat, origenLng, destinoLat, destinoLng, ...publico } = e;
  let enVivo = null;
  let etaMin: number | null = null;
  let polilinea: [number, number][] | null = null;
  if (e.estado === "recogido") {
    const { rows: [p] } = await pool.query(`SELECT lat::float8 AS lat, lng::float8 AS lng, accuracy_m AS "precisionM", recorded_at AS "actualizadoEn"
      FROM parcel_positions WHERE parcel_id=$1 AND recorded_at > now() - interval '10 minutes' ORDER BY recorded_at DESC LIMIT 1`, [id]);
    if (p) {
      const destino = { lat: destinoLat, lng: destinoLng };
      const ruta = calcularRuta({ lat: p.lat, lng: p.lng }, destino);
      etaMin = ruta.duracionMin;
      polilinea = ruta.polilinea;
      enVivo = { repartidor: { lat: p.lat, lng: p.lng }, precisionM: p.precisionM, actualizadoEn: p.actualizadoEn,
        sede: { lat: origenLat, lng: origenLng }, destino, faltanM: ruta.distanciaM, etaMin: ruta.duracionMin, polilinea: ruta.polilinea };
    }
  }
  if (etaMin === null && ["solicitado", "aceptado", "recogido"].includes(e.estado)) {
    const est = estimarEntregaMin({
      sede: { lat: origenLat, lng: origenLng },
      destino: { lat: destinoLat, lng: destinoLng },
      preparacionMin: 0,
      enCamino: e.estado === "recogido",
    });
    etaMin = est.min;
    polilinea = est.polilinea;
  }
  return { ...publico, etaMin, polilinea, enVivo };
}

/** El remitente puede cancelar mientras el aliado no lo acepte. */
export async function cancelarEnvio(pool: Pool, token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) throw new PurchaseError(404, "ENVIO_DESCONOCIDO", "No se encontró este envío.");
  return transaction(pool, async client => {
    const { rows: [e] } = await client.query("SELECT id, state FROM parcels WHERE tracking_hash=$1 FOR UPDATE", [huella(token)]);
    if (!e) throw new PurchaseError(404, "ENVIO_DESCONOCIDO", "No se encontró este envío.");
    if (e.state !== "solicitado") throw new PurchaseError(409, "ESTADO_INVALIDO", "El aliado ya aceptó el envío. Comunícate con él para cancelarlo.");
    await client.query("UPDATE parcels SET state='cancelado', reason='Cancelado por el remitente', closed_at=clock_timestamp() WHERE id=$1", [e.id]);
    await retirarOfertas(client, { tipo: "envio", id: e.id }, "Cancelado por el remitente");
    await client.query("INSERT INTO parcel_events(parcel_id,state,actor,reason) VALUES($1,'cancelado','remitente','Cancelado por el remitente')", [e.id]);
    return { estado: "cancelado" };
  });
}

// ---- Portal del aliado ----

export async function enviosOperador(pool: Pool, carrierId: string, riderId: string | null = null) {
  const { rows } = await pool.query(`SELECT ${ESTADO_PUBLICO},
      CASE WHEN p.state IN ('aceptado','recogido') THEN p.sender_name END AS remitente,
      CASE WHEN p.state IN ('aceptado','recogido') THEN p.sender_contact END AS "contactoRemitente",
      CASE WHEN p.state IN ('aceptado','recogido') THEN p.recipient_contact END AS "contactoDestinatario",
      CASE WHEN p.state IN ('aceptado','recogido') THEN jsonb_build_object('lat',p.dest_lat::float8,'lng',p.dest_lng::float8) END AS "destinoPunto",
      jsonb_build_object('lat',p.origin_lat::float8,'lng',p.origin_lng::float8) AS "origenPunto",
      p.carrier_cents AS "aliadoCentimos",
      CASE WHEN p.cash_tendered_cents IS NULL THEN NULL ELSE p.cash_tendered_cents - p.fee_cents END AS "vueltoCentimos",
      p.rider_id AS repartidor, (SELECT r.name FROM delivery_riders r WHERE r.id=p.rider_id) AS "repartidorNombre", p.unassigned_since AS "sinRepartidorDesde",
      (SELECT f.rider_id FROM delivery_offers f WHERE f.parcel_id=p.id AND f.state='pendiente') AS "ofrecidoA"
    FROM parcels p WHERE p.carrier_id=$1 AND ($2::text IS NULL OR p.rider_id=$2)
      AND (p.state IN ('solicitado','aceptado','recogido') OR p.created_at > now() - interval '2 days')
    ORDER BY (p.state IN ('solicitado','aceptado','recogido')) DESC, p.created_at DESC LIMIT 50`, [carrierId, riderId]);
  return { envios: rows };
}

const DESTINOS_ENVIO: Record<string, string[]> = { solicitado: ["aceptado", "rechazado"], aceptado: ["recogido", "incidencia"], recogido: ["entregado", "incidencia"] };

export async function actuarEnvio(pool: Pool, carrierId: string, ref: string, entrada: Record<string, unknown>, riderId: string | null = null) {
  const estado = texto(entrada.estado, "la acción", 30), intento = texto(entrada.intento, "el identificador de intento", 128);
  const conMotivo = estado === "rechazado" || estado === "incidencia";
  const motivo = conMotivo ? texto(entrada.motivo, "el motivo", 300) : null;
  return transaction(pool, async client => {
    const previo = (await client.query(`SELECT p.reference, e.state, e.reason FROM parcel_events e JOIN parcels p ON p.id=e.parcel_id
      WHERE e.actor=$1 AND e.attempt=$2`, [riderId ?? carrierId, intento])).rows[0];
    if (previo) {
      if (previo.reference !== ref || previo.state !== estado || (previo.reason ?? null) !== motivo)
        throw new PurchaseError(409, "INTENTO_DISTINTO", "Este intento ya se utilizó con otros datos.");
      return { referencia: ref, estado };
    }
    const { rows: [e] } = await client.query("SELECT id, state, rider_id FROM parcels WHERE reference=$1 AND carrier_id=$2 FOR UPDATE", [ref, carrierId]);
    if (!e || (riderId && e.rider_id !== riderId)) throw new PurchaseError(404, "ENVIO_DESCONOCIDO", "El envío no pertenece a este aliado.");
    if (!DESTINOS_ENVIO[e.state]?.includes(estado)) throw new PurchaseError(409, "ESTADO_INVALIDO", "El envío ya no admite esta acción.");
    if (riderId && e.state === "solicitado") throw new PurchaseError(409, "ESTADO_INVALIDO", "Responde la oferta para tomar el envío.");
    // 030 · El repartidor no cancela: antes del recojo suelta el envío; después, el despachador reasigna (incidencia).
    if (riderId && estado === "incidencia") throw new PurchaseError(403, "INCIDENCIA_DEL_DESPACHO", "Avisa a tu despachador: él registra la incidencia y reasigna el envío.");
    if (e.state === "solicitado") await retirarOfertas(client, { tipo: "envio", id: e.id }, estado === "aceptado" ? "Lo tomó el despachador" : "Rechazado por el despachador");
    const cierra = estado === "entregado" || conMotivo;
    await client.query(`UPDATE parcels SET state=$2, reason=coalesce($3,reason),
        accepted_at=CASE WHEN $2='aceptado' THEN clock_timestamp() ELSE accepted_at END,
        picked_up_at=CASE WHEN $2='recogido' THEN clock_timestamp() ELSE picked_up_at END,
        delivered_at=CASE WHEN $2='entregado' THEN clock_timestamp() ELSE delivered_at END,
        closed_at=CASE WHEN $4 THEN clock_timestamp() ELSE closed_at END WHERE id=$1`, [e.id, estado, motivo, cierra]);
    await client.query("INSERT INTO parcel_events(parcel_id,state,actor,reason,attempt) VALUES($1,$2,$3,$4,$5)", [e.id, estado, riderId ?? carrierId, motivo, intento]);
    return { referencia: ref, estado };
  });
}

export async function posicionEnvio(pool: Pool, carrierId: string, ref: string, datos: Record<string, unknown>) {
  const p = leerPunto({ lat: datos.lat, lng: datos.lng });
  if (!p) throw new PurchaseError(400, "UBICACION_INVALIDA", "Revisa la latitud y la longitud.");
  const precision = datos.precisionM == null ? null : Number(datos.precisionM);
  if (precision !== null && (!Number.isFinite(precision) || precision < 0)) throw new PurchaseError(400, "UBICACION_INVALIDA", "Revisa la precisión.");
  const { rows: [e] } = await pool.query(`SELECT id, state, origin_lat::float8 AS lat, origin_lng::float8 AS lng,
      (SELECT max(recorded_at) FROM parcel_positions WHERE parcel_id=parcels.id) AS ultimo FROM parcels WHERE reference=$1 AND carrier_id=$2`, [ref, carrierId]);
  if (!e) throw new PurchaseError(404, "ENVIO_DESCONOCIDO", "El envío no pertenece a este aliado.");
  if (!["aceptado", "recogido"].includes(e.state)) throw new PurchaseError(409, "VIAJE_NO_EN_CURSO", "Solo se comparte la ubicación de un envío en curso.");
  if (recorridoM({ lat: e.lat, lng: e.lng }, p) > 60_000) throw new PurchaseError(400, "UBICACION_IMPROBABLE", "La ubicación está demasiado lejos del recojo.");
  if (e.ultimo && Date.now() - new Date(e.ultimo).getTime() < 5_000) return { guardada: false };
  await pool.query("INSERT INTO parcel_positions(parcel_id,carrier_id,lat,lng,accuracy_m) VALUES($1,$2,$3,$4,$5)",
    [e.id, carrierId, p.lat, p.lng, precision === null ? null : Math.min(5000, Math.round(precision))]);
  return { guardada: true };
}
