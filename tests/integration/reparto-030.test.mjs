process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
// 030 · Decisiones de reparto tomadas de las grandes apps: soltar un viaje solo antes del recojo (después, incidencia del
// despachador con decisión de pago), reoferta prioritaria, saldo y tope de efectivo, horario nocturno sin efectivo,
// liquidación del operador con diferencias por repartidor y avisos push sin datos sensibles (simulado y Web Push local).
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, randomUUID, verify } from "node:crypto";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const { confirmOrder, openCart, reviewCart } = await import("../../src/compra-servidor/compras.ts");
const { opcionesEntrega } = await import("../../src/despacho/cotizacion.ts");
const asignacion = await import("../../src/despacho/asignacion.ts");
const envios = await import("../../src/envios/envios.ts");
const push = await import("../../src/avisos/push-servidor.ts");
const rutaOperador = await import("../../src/app/api/v1/operador/[...ruta]/route.ts");
const rutaPush = await import("../../src/app/api/v1/seguimiento/[token]/push/route.ts");
resolver.deregister();

const CERCA = { lat: -13.1604, lng: -74.2252 };
let base, ensayo, cookieDespacho;
const riders = {};

async function llamar(cookie, ruta, method = "GET", datos) {
  const headers = new Headers({ "x-forwarded-for": "10.30.1." + Math.floor(Math.random() * 200) });
  if (cookie) headers.set("cookie", cookie);
  if (datos !== undefined) headers.set("content-type", "application/json");
  const [camino] = ruta.split("?");
  const r = await rutaOperador[method](new NextRequest("http://localhost/api/v1/operador/" + ruta, { method, headers, body: datos === undefined ? undefined : JSON.stringify(datos) }),
    { params: Promise.resolve({ ruta: camino.split("/") }) });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie") };
}
const despacho = (ruta, method, datos) => llamar(cookieDespacho, ruta, method, datos);
const comoRider = (clave, ruta, method, datos) => llamar(riders[clave].cookie, ruta, method, datos);
const q = (sql, p) => base.pool.query(sql, p).then(r => r.rows);

async function pedido(medioPago = "efectivo") {
  const t = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { cartToken } = await openCart(base.pool, { branchId: "A1", entryToken: t.direct_entry_token });
  const rev = await reviewCart(base.pool, { cartToken, items: [{ productId: "A-P02", quantity: 1 }], medioPago,
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 321" } });
  const r = await confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000555" });
  const [{ id }] = await q("SELECT id::text FROM orders WHERE reference=$1", [r.reference]);
  return { ref: r.reference, id, tracking: r.trackingToken };
}
const envio = (medioPago = "efectivo") => envios.solicitarEnvio(base.pool, { intento: randomUUID(), remitente: "Remitente Ficticio", contactoRemitente: "966000111",
  direccionOrigen: "Jr. Ficticio 100", origen: { lat: -13.1601, lng: -74.2251 }, destinatario: "Destinatario Ficticio", contactoDestinatario: "966000222",
  direccionDestino: "Av. Ensayo 200", destino: { lat: -13.1750, lng: -74.2100 }, descripcion: "Llaves y un libro", tamano: "pequeno", medioPago, declaraPermitido: true });
const pendienteDe = async ref => (await q(`SELECT f.id::text, f.rider_id AS rider, extract(epoch FROM f.expires_at - f.offered_at)::int AS plazo FROM delivery_offers f
  LEFT JOIN delivery_trips t ON t.order_id=f.order_id LEFT JOIN orders o ON o.id=t.order_id LEFT JOIN parcels p ON p.id=f.parcel_id
  WHERE (o.reference=$1 OR p.reference=$1) AND f.state='pendiente'`, [ref]))[0];
const clavePorId = id => Object.keys(riders).find(k => riders[k].id === id);
async function limpiar() {
  await q("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp() WHERE state='pendiente'");
  await q("UPDATE parcels SET state='cancelado', closed_at=now() WHERE state IN ('solicitado','aceptado','recogido')");
  await q("UPDATE delivery_trips SET state='cancelado' WHERE state IN ('solicitado','aceptado','retirado')");
}
const turno = (clave, disponible) => comoRider(clave, "turno", "POST", { disponible, ...CERCA });

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
  cookieDespacho = (await despacho("sesion", "POST", { login: "operador.local", password: "AliadoLocal-002!" })).cookie.split(";")[0];
  for (const [clave, datos] of Object.entries({
    ana: { nombre: "Ana Ficticia", usuario: "ana.030", celular: "966300001", placa: "ABC-301", documento: "40030001" },
    beto: { nombre: "Beto Ficticio", usuario: "beto.030", celular: "966300002", placa: "ABC-302", documento: "40030002" } })) {
    const r = await despacho("repartidores", "POST", { vehiculo: "moto", tipoDocumento: "DNI", ...datos });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    riders[clave] = { id: r.body.id };
    const login = await llamar(null, "sesion", "POST", { login: datos.usuario, password: r.body.claveTemporal });
    riders[clave].cookie = login.cookie.split(";")[0];
    assert.equal((await comoRider(clave, "clave", "POST", { actual: r.body.claveTemporal, nueva: "Reparto-Ficticio-30" })).status, 200);
    await base.pool.query("UPDATE delivery_riders SET docs_status='aprobado', training_completed=true, legal_version='v1.0-2026-12' WHERE id=$1", [r.body.id]);
  }
});
after(async () => {
  delete process.env.QATU_PROVEEDOR_PUSH;
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("030 AC-01 · soltar solo antes del recojo; el pedido sigue y pasa a otro; después del recojo solo el despachador reasigna y decide el pago", async () => {
  await turno("ana", true); await turno("beto", true);
  const v = await pedido();
  const primera = await pendienteDe(v.ref);
  assert.ok(primera, "el viaje se ofrece");
  assert.equal(primera.plazo, 60, "el plazo de cada oferta es el del operador (60 s), no el del ciclo de fondo");
  const x = clavePorId(primera.rider), y = x === "ana" ? "beto" : "ana";
  assert.equal((await comoRider(x, "ofertas/" + primera.id, "POST", { decision: "aceptar" })).status, 200);
  // Validación del motivo.
  assert.equal((await comoRider(x, "viajes/" + v.ref + "/soltar", "POST", { motivo: "me aburrí" })).status, 400);
  assert.equal((await comoRider(x, "viajes/" + v.ref + "/soltar", "POST", { motivo: "otro" })).status, 400, "«otro» exige contar qué pasó");
  assert.equal((await comoRider(y, "viajes/" + v.ref + "/soltar", "POST", { motivo: "accidente" })).status, 404, "no se suelta un viaje ajeno");
  const r = await comoRider(x, "viajes/" + v.ref + "/soltar", "POST", { motivo: "moto_averiada" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const [t] = await q("SELECT state, rider_id, released_at IS NOT NULL AS soltado FROM delivery_trips WHERE order_id=$1", [v.id]);
  assert.deepEqual(t, { state: "solicitado", rider_id: null, soltado: true });
  const [o] = await q("SELECT status FROM orders WHERE id=$1", [v.id]);
  assert.notEqual(o.status, "cancelado", "el pedido no se cancela");
  const segunda = await pendienteDe(v.ref);
  assert.equal(segunda.rider, riders[y].id, "pasa al otro repartidor y no a quien lo soltó");
  assert.equal((await comoRider(x, "viajes/" + v.ref + "/soltar", "POST", { motivo: "moto_averiada" })).body.repetido, true, "idempotente");
  const [rel] = await q("SELECT kind, reason FROM delivery_rider_releases WHERE rider_id=$1", [riders[x].id]);
  assert.deepEqual(rel, { kind: "soltado", reason: "moto_averiada" });

  // Y acepta y recoge: ya no puede soltarlo ni cancelarlo.
  assert.equal((await comoRider(y, "ofertas/" + segunda.id, "POST", { decision: "aceptar" })).status, 200);
  await q("UPDATE orders SET status='listo' WHERE id=$1", [v.id]);
  assert.equal((await comoRider(y, "viajes/" + v.ref, "POST", { estado: "retirado", intento: randomUUID() })).status, 200);
  assert.equal((await comoRider(y, "viajes/" + v.ref + "/soltar", "POST", { motivo: "accidente" })).body.code, "YA_RECOGIDO");
  assert.equal((await comoRider(y, "viajes/" + v.ref, "POST", { estado: "incidencia", motivo: "x", intento: randomUUID() })).body.code, "INCIDENCIA_DEL_DESPACHO");
  // El despachador registra la incidencia: lo lleva X, pero Y (que lo recogió) cobra el viaje.
  assert.equal((await despacho("viajes/" + v.ref + "/asignar", "POST", { repartidor: riders[x].id, motivo: "accidente" })).body.code, "DATOS_INVALIDOS", "debe decidir el pago");
  const re = await despacho("viajes/" + v.ref + "/asignar", "POST", { repartidor: riders[x].id, motivo: "accidente", pago: "anterior" });
  assert.equal(re.status, 200, JSON.stringify(re.body));
  const [t2] = await q("SELECT state, rider_id, paid_rider_id FROM delivery_trips WHERE order_id=$1", [v.id]);
  assert.deepEqual(t2, { state: "retirado", rider_id: riders[x].id, paid_rider_id: riders[y].id });
  assert.equal((await comoRider(x, "viajes/" + v.ref, "POST", { estado: "entregado", intento: randomUUID() })).status, 200);
  const cuadre = (await despacho("cuadre")).body.repartidores;
  const [esperado] = await q("SELECT (o.total_cents+t.fee_cents)::int AS efectivo, t.carrier_cents AS ganancia FROM orders o JOIN delivery_trips t ON t.order_id=o.id WHERE o.id=$1", [v.id]);
  const filaX = cuadre.find(c => c.id === riders[x].id), filaY = cuadre.find(c => c.id === riders[y].id);
  assert.equal(filaX.efectivoCentimos, esperado.efectivo, "el efectivo es de quien entrega");
  assert.equal(filaX.gananciaCentimos, 0, "quien soltó antes del recojo no cobra; aquí el pago fue al anterior");
  assert.equal(filaY.gananciaCentimos, esperado.ganancia, "el despachador decidió pagar a quien lo recogió");
  const lista = (await despacho("repartidores")).body.repartidores;
  assert.equal(lista.find(r => r.id === riders[x].id).soltadosHoy, 1);
});

test("030 AC-02 · lo soltado se vuelve a ofrecer antes que lo nuevo", async () => {
  await limpiar();
  await turno("ana", false); await turno("beto", false);
  const nuevo = await pedido("yape");
  const soltado = await pedido("yape");
  assert.equal((await despacho("viajes/" + soltado.ref + "/asignar", "POST", { repartidor: riders.ana.id })).status, 200);
  assert.equal((await comoRider("ana", "viajes/" + soltado.ref + "/soltar", "POST", { motivo: "demora_local" })).status, 200);
  assert.equal(await pendienteDe(soltado.ref), undefined, "Ana no lo recibe de nuevo y nadie más está disponible");
  await turno("beto", true);
  assert.ok(await pendienteDe(soltado.ref), "Beto recibe primero el viaje soltado, aunque el otro es más antiguo");
  assert.equal(await pendienteDe(nuevo.ref), undefined);
});

test("030 AC-03 · tope de efectivo en mano: sin ofertas en efectivo hasta rendir; sí Yape o Plin", async () => {
  await limpiar();
  await turno("ana", false); await turno("beto", true);
  // Beto lleva Envíos en efectivo hasta tener efectivo en mano (cobra el envío y retiene solo su parte).
  for (let i = 0; i < 6 && (await q("SELECT rider_saldo_efectivo($1) AS s", [riders.beto.id]))[0].s <= 0; i++) {
    const e = await envio("efectivo");
    const o = await pendienteDe(e.referencia);
    assert.equal((await comoRider("beto", "ofertas/" + o.id, "POST", { decision: "aceptar" })).status, 200);
    for (const estado of ["recogido", "entregado"]) assert.equal((await comoRider("beto", "envios/" + e.referencia, "POST", { estado, intento: randomUUID() })).status, 200);
  }
  const [{ saldo }] = await q("SELECT rider_saldo_efectivo($1) AS saldo", [riders.beto.id]);
  assert.ok(saldo > 0);
  assert.equal((await despacho("reglas", "POST", { limiteEfectivoCentimos: -5 })).status, 400);
  assert.equal((await despacho("reglas", "POST", { sinEfectivoDesde: "21:00" })).status, 400, "desde sin hasta");
  assert.equal((await despacho("reglas", "POST", { limiteEfectivoCentimos: saldo })).status, 200);
  const enEfectivo = await envio("efectivo");
  assert.equal(await pendienteDe(enEfectivo.referencia), undefined, "Beto llegó a su tope");
  const conYape = await envio("yape");
  assert.equal((await pendienteDe(conYape.referencia))?.rider, riders.beto.id);
  const beto = (await despacho("repartidores")).body.repartidores.find(r => r.id === riders.beto.id);
  assert.equal(beto.topeEfectivo, true);
  assert.equal(beto.saldoEfectivoCentimos, saldo);
  // Al subir el tope, lo que esperaba se ofrece.
  await q("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp() WHERE state='pendiente'");
  assert.equal((await despacho("reglas", "POST", { limiteEfectivoCentimos: 30000 })).body.limiteEfectivoCentimos, 30000);
  assert.ok(await pendienteDe(enEfectivo.referencia));
});

test("030 AC-04 · horario nocturno sin efectivo: el reparto pide Yape o Plin", async () => {
  await limpiar();
  const reglas = (await despacho("reglas", "POST", { limiteEfectivoCentimos: 30000, sinEfectivoDesde: "14:00", sinEfectivoHasta: "16:00" })).body;
  assert.equal(reglas.sinEfectivoAhora, true);
  await assert.rejects(pedido("efectivo"), e => e.code === "EFECTIVO_NOCTURNO");
  await assert.rejects(envio("efectivo"), e => e.code === "EFECTIVO_NOCTURNO");
  assert.ok((await pedido("yape")).ref, "con Yape sí");
  await despacho("reglas", "POST", { limiteEfectivoCentimos: 30000, sinEfectivoDesde: null, sinEfectivoHasta: null });
  assert.ok((await pedido("efectivo")).ref);
});

test("030 AC-05 · la liquidación del operador cruza lo rendido con comercios y plataforma y muestra diferencias por repartidor", async () => {
  const liq = (await despacho("liquidacion")).body;
  assert.match(liq.firma, /^[a-f0-9]{64}$/);
  assert.equal(liq.resumen.cuadra, true);
  const conEntregas = liq.repartidores.find(f => f.efectivoCentimos > 0);
  assert.ok(conEntregas, "hay un repartidor con efectivo del día");
  assert.equal(conEntregas.cerrado, false);
  const fecha = liq.fecha;
  const corto = conEntregas.aRendirCentimos - 50;
  assert.equal((await despacho("cuadre", "POST", { repartidor: conEntregas.id, fecha, recibidoCentimos: corto, nota: "Faltó vuelto" })).status, 200);
  const despues = (await despacho("liquidacion")).body;
  const fila = despues.repartidores.find(f => f.id === conEntregas.id);
  assert.equal(fila.diferenciaCentimos, -50);
  assert.equal(fila.nota, "Faltó vuelto");
  assert.equal(despues.resumen.rendidoCentimos, despues.repartidores.reduce((s, f) => s + (f.recibidoCentimos ?? 0), 0));
  for (const f of despues.repartidores) assert.equal(f.aRendirCentimos, Math.max(0, f.efectivoCentimos - f.gananciaCentimos), f.nombre);
  assert.equal(despues.resumen.cobradoCentimos, despues.resumen.efectivoEquipoCentimos + despues.resumen.efectivoDespachadorCentimos);
  assert.ok(despues.resumen.aComerciosCentimos > 0, "los pedidos en efectivo corresponden a los comercios");
  assert.notEqual(despues.firma, liq.firma, "la constancia cambia al cerrar una rendición");
  // La diferencia queda como deuda en su saldo de efectivo.
  const [{ saldo }] = await q("SELECT rider_saldo_efectivo($1) AS saldo", [conEntregas.id]);
  assert.ok(saldo >= 50);
});

// ── Avisos push ──
function receptorLocal() {
  const recibidos = [];
  let respuesta = 201;
  const servidor = createServer((req, res) => {
    const partes = [];
    req.on("data", d => partes.push(d));
    req.on("end", () => { recibidos.push({ headers: req.headers, cuerpo: Buffer.concat(partes), ruta: req.url }); res.writeHead(respuesta).end(); });
  });
  return new Promise(r => servidor.listen(0, "127.0.0.1", () => r({ url: `http://127.0.0.1:${servidor.address().port}`, recibidos, servidor,
    responder: c => { respuesta = c; } })));
}
function descifrar(cuerpo, cliente, auth) {
  const sal = cuerpo.subarray(0, 16), largo = cuerpo[20], servidorPub = cuerpo.subarray(21, 21 + largo), datos = cuerpo.subarray(21 + largo);
  const ikm = Buffer.from(hkdfSync("sha256", cliente.computeSecret(servidorPub), auth, Buffer.concat([Buffer.from("WebPush: info\0"), cliente.getPublicKey(), servidorPub]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, sal, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, sal, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(datos.subarray(datos.length - 16));
  const claro = Buffer.concat([d.update(datos.subarray(0, datos.length - 16)), d.final()]);
  assert.equal(claro[claro.length - 1], 2, "delimitador del último registro");
  return JSON.parse(claro.subarray(0, -1).toString());
}
function vapidValido(cabecera, origen) {
  const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(cabecera);
  const [h, c, f] = jwt.split(".");
  const raw = Buffer.from(k, "base64url");
  const clave = createPublicKey({ key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") }, format: "jwk" });
  const reclamos = JSON.parse(Buffer.from(c, "base64url"));
  return verify("sha256", Buffer.from(h + "." + c), { key: clave, dsaEncoding: "ieee-p1363" }, Buffer.from(f, "base64url")) && reclamos.aud === origen && reclamos.exp > Date.now() / 1000;
}

test("030 AC-06 · avisos de oferta, pedido nuevo y estado, sin datos sensibles; Web Push cifrado solo a hosts permitidos", async () => {
  await limpiar();
  await turno("ana", true); await turno("beto", false);
  const receptor = await receptorLocal();
  const cliente = createECDH("prime256v1"); cliente.generateKeys();
  const auth = randomBytes(16);
  const sub = endpoint => ({ canal: "webpush", endpoint, claves: { p256dh: cliente.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } });
  // Por defecto el navegador no se suscribe: hacerlo contactaría al servicio de avisos del navegador (un tercero).
  assert.equal((await comoRider("ana", "avisos")).body.suscribible, false);
  process.env.QATU_PROVEEDOR_PUSH = "webpush"; process.env.QATU_PUSH_HOSTS_PERMITIDOS = "127.0.0.1";
  assert.equal((await comoRider("ana", "avisos")).body.suscribible, false, "solo el equipo local no habilita suscribirse");
  process.env.QATU_PUSH_HOSTS_PERMITIDOS = "127.0.0.1,fcm.googleapis.com";
  assert.equal((await comoRider("ana", "avisos")).body.suscribible, true, "con un servicio externo autorizado expresamente");
  delete process.env.QATU_PROVEEDOR_PUSH; delete process.env.QATU_PUSH_HOSTS_PERMITIDOS;
  // Suscripciones inválidas.
  assert.equal((await comoRider("ana", "avisos", "POST", sub("http://otro.sitio/push"))).status, 400, "http solo para el equipo local");
  assert.equal((await comoRider("ana", "avisos", "POST", { ...sub(receptor.url + "/a"), claves: { p256dh: "corta", auth: "x" } })).status, 400);
  assert.equal((await comoRider("ana", "avisos", "POST", { ...sub(receptor.url + "/a"), eventos: ["pedido_nuevo"] })).status, 400, "eventos del rol");
  assert.equal((await comoRider("ana", "avisos", "POST", sub(receptor.url + "/ana"))).status, 200);
  assert.equal((await comoRider("ana", "avisos", "POST", sub("https://fcm.googleapis.com/fcm/send/ficticio-030"))).status, 200);
  await push.suscribirPush(base.pool, { tipo: "sede", id: "A1" }, sub(receptor.url + "/sede"));

  // Pedido nuevo → aviso al local; oferta → aviso urgente a Ana; seguimiento → comprador.
  const v = await pedido();
  const rp = await rutaPush.POST(new NextRequest("http://localhost/api/v1/seguimiento/" + v.tracking + "/push", { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify(sub(receptor.url + "/comprador")) }), { params: Promise.resolve({ token: v.tracking }) });
  assert.equal(rp.status, 200);
  await q("UPDATE orders SET status='confirmado' WHERE id=$1", [v.id]);
  const bandeja = await q("SELECT o.event, o.title, o.body, o.urgent, o.ttl_seconds, s.target_kind FROM push_outbox o JOIN push_subscriptions s ON s.id=o.subscription_id WHERE o.state='pendiente'");
  const oferta = bandeja.find(b => b.event === "oferta" && b.target_kind === "repartidor");
  assert.ok(oferta && oferta.urgent && oferta.ttl_seconds <= 60, "oferta urgente con la vida de la oferta");
  assert.ok(bandeja.some(b => b.event === "pedido_nuevo" && b.target_kind === "sede"));
  assert.ok(bandeja.some(b => b.event === "estado_pedido" && b.target_kind === "pedido"));
  const texto = JSON.stringify(bandeja);
  for (const sensible of ["Compra Ficticia", "966000555", "Jr. Ficticio 321"]) assert.equal(texto.includes(sensible), false, "sin " + sensible);

  // Proveedor simulado: nada sale del equipo.
  const antes = receptor.recibidos.length;
  const sim = await push.despacharAvisos(base.pool);
  assert.ok(sim.simulado >= 3);
  assert.equal(receptor.recibidos.length, antes);

  // Web Push: cifrado y firmado hacia el receptor local; el servicio externo queda retenido sin ninguna conexión.
  const fetchOriginal = globalThis.fetch;
  const hosts = [];
  globalThis.fetch = (url, init) => { hosts.push(new URL(url).hostname); return fetchOriginal(url, init); };
  process.env.QATU_PROVEEDOR_PUSH = "webpush";
  try {
    await q("UPDATE orders SET status='en preparación' WHERE id=$1", [v.id]);
    await q("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp() WHERE state='pendiente'");
    const e = await envio("yape");
    assert.ok(await pendienteDe(e.referencia));
    const r = await push.despacharAvisos(base.pool);
    assert.ok(r.enviado >= 2, JSON.stringify(r));
    assert.ok(r.retenido >= 1, "el servicio de avisos de Google queda retenido");
    assert.deepEqual([...new Set(hosts)], ["127.0.0.1"], "ninguna conexión a servicios externos");
    const aAna = receptor.recibidos.filter(x => x.ruta === "/ana").at(-1);
    assert.equal(aAna.headers["content-encoding"], "aes128gcm");
    assert.equal(aAna.headers.urgency, "high");
    assert.ok(vapidValido(aAna.headers.authorization, receptor.url));
    const claro = descifrar(aAna.cuerpo, cliente, auth);
    assert.equal(claro.urgente, true);
    assert.match(claro.cuerpo, /^Ganas S\/ \d+\.\d{2}/);
    const [ret] = await q("SELECT detail FROM push_outbox WHERE state='retenido' LIMIT 1");
    assert.match(ret.detail, /externo|autorizaci/);
    // Una suscripción que ya no existe (410) se revoca.
    receptor.responder(410);
    await q("UPDATE orders SET status='listo' WHERE id=$1", [v.id]);
    await push.despacharAvisos(base.pool);
    const [rev] = await q("SELECT revoked_at IS NOT NULL AS revocada FROM push_subscriptions WHERE endpoint LIKE '%/comprador'");
    assert.equal(rev.revocada, true);
  } finally {
    globalThis.fetch = fetchOriginal;
    delete process.env.QATU_PROVEEDOR_PUSH;
    receptor.servidor.close();
  }
});
