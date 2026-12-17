import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import sharp from "sharp";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, reviewCart } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { actuarOperador, viajesOperador } from "../../src/despacho/operador.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const gestion = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
const comprobantes = await import("../../src/app/api/v1/gestion/comprobantes/[id]/route.ts");
const seguimiento = await import("../../src/app/api/v1/seguimiento/[token]/route.ts");
const pago = await import("../../src/app/api/v1/seguimiento/[token]/pago/route.ts");
const liquidaciones = await import("../../src/app/api/v1/liquidaciones/route.ts");
resolver.deregister();

let base, tokens;
let duenoA, encargadoA, cocinaA, duenoB;
let ip = 0;
process.env.QATU_PROXIES_CONFIABLES = "1";

async function llamarGestion(url, method = "GET", cookie = "", datos) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (datos) headers.set("content-type", "application/json");
  const request = new NextRequest("http://localhost/api/v1/gestion/" + url, { method, headers, body: datos ? JSON.stringify(datos) : undefined });
  const respuesta = await gestion[method](request, { params: Promise.resolve({ ruta: url.split("?")[0].split("/") }) });
  return { status: respuesta.status, body: await respuesta.json(), respuesta };
}
async function login(usuario) {
  const { respuesta, status } = await llamarGestion("sesion", "POST", "", { login: usuario, password: "SoloLocal-001!" });
  assert.equal(status, 200);
  return respuesta.headers.get("set-cookie").split(";")[0];
}
async function verSeguimiento(token) {
  const r = await seguimiento.GET(new Request("http://localhost/api/v1/seguimiento/" + token), { params: Promise.resolve({ token }) });
  return r.json();
}
async function enviarPago(token, { intento = randomUUID(), codigo, captura } = {}) {
  const headers = new Headers({ "x-forwarded-for": "10.14.0." + (++ip % 250) });
  let body;
  if (captura) {
    body = new FormData();
    body.set("intento", intento);
    body.set("codigo", codigo ?? "");
    body.set("captura", new File([captura], "captura.png", { type: "image/png" }));
  } else {
    headers.set("content-type", "application/json");
    body = JSON.stringify({ intento, codigo });
  }
  const request = new NextRequest(`http://localhost/api/v1/seguimiento/${token}/pago`, { method: "POST", headers, body });
  const r = await pago.POST(request, { params: Promise.resolve({ token }) });
  return { status: r.status, body: await r.json(), intento };
}
async function pedido(medioPago, { producto = "A-P02", entrega } = {}) {
  const carrito = await openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token });
  const revision = await reviewCart(base.pool, { cartToken: carrito.cartToken, items: [{ productId: producto, quantity: 1 }], medioPago, ...(entrega ? { entrega } : {}) });
  return confirmOrder(base.pool, { cartToken: carrito.cartToken, revision: revision.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000111" });
}
const avanzar = async (ref, pasos) => {
  for (const [cookie, estado, extra] of pasos) {
    const r = await llamarGestion(`pedidos/${ref}/estado`, "POST", cookie, { estado, ...(extra ?? {}) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
};

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  tokens = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  [duenoA, encargadoA, cocinaA, duenoB] = await Promise.all(["dueno.a", "encargado.a", "cocina.a", "dueno.b"].map(login));
});

after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("014 AC-01 · billetera de la sede configurable solo por el dueño", async () => {
  assert.equal((await llamarGestion("configuracion", "PATCH", encargadoA, { celularBilletera: "987654321" })).status, 403);
  assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { celularBilletera: "123" })).status, 400);
  assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { titularBilletera: "x" })).status, 400);
  const ok = await llamarGestion("configuracion", "PATCH", duenoA, { celularBilletera: "987 654 321", titularBilletera: "Pollería Prueba (ficticia)" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.celularBilletera, "987654321");
  assert.equal(ok.body.titularBilletera, "Pollería Prueba (ficticia)");
  assert.deepEqual(ok.body.mediosPago, ["efectivo", "yape", "plin"], "No cambia los medios de pago.");
  assert.equal((await llamarGestion("configuracion", "GET", duenoB)).body.celularBilletera, null);
});

test("014 AC-02 · constancia del comprador: código o captura, idempotencia y controles", async () => {
  const efectivo = await pedido("efectivo");
  assert.equal((await verSeguimiento(efectivo.trackingToken)).pago, undefined, "El efectivo no muestra pago digital.");
  assert.equal((await enviarPago(efectivo.trackingToken, { codigo: "123456" })).body.code, "SIN_PAGO_DIGITAL");

  const yape = await pedido("yape");
  const inicial = await verSeguimiento(yape.trackingToken);
  assert.deepEqual(inicial.pago, { estado: "por_pagar", billetera: { celular: "987654321", titular: "Pollería Prueba (ficticia)" }, motivoRechazo: null, ultimoCodigo: null });

  assert.equal((await enviarPago(yape.trackingToken, {})).status, 400, "Sin código ni captura");
  assert.equal((await enviarPago(yape.trackingToken, { codigo: "12ab" })).status, 400);
  assert.equal((await enviarPago("x".repeat(43), { codigo: "123456" })).status, 404);

  const primera = await enviarPago(yape.trackingToken, { codigo: "0012 3456" });
  assert.equal(primera.status, 200, JSON.stringify(primera.body));
  assert.deepEqual([primera.body.estadoPago, primera.body.repetido], ["por_confirmar", false]);
  const repetida = await enviarPago(yape.trackingToken, { intento: primera.intento, codigo: "00123456" });
  assert.deepEqual([repetida.status, repetida.body.repetido], [200, true], "Reintento del mismo envío.");
  assert.equal((await enviarPago(yape.trackingToken, { intento: primera.intento, codigo: "99999999" })).body.code, "INTENTO_REUTILIZADO");
  assert.equal((await enviarPago(yape.trackingToken, { codigo: "7777777" })).body.code, "COMPROBANTE_PENDIENTE");
  assert.equal((await verSeguimiento(yape.trackingToken)).pago.ultimoCodigo, "00123456");

  // El mismo código no sirve para otro pedido de la sede.
  const plin = await pedido("plin");
  assert.equal((await enviarPago(plin.trackingToken, { codigo: "00123456" })).body.code, "CODIGO_REPETIDO");

  // Captura: se vuelve a codificar en WebP y solo la ve la gestión de la sede.
  const png = await sharp({ create: { width: 60, height: 90, channels: 3, background: "#7b2d8e" } }).png().toBuffer();
  assert.equal((await enviarPago(plin.trackingToken, { captura: Buffer.from("no es imagen") })).status, 415);
  const conCaptura = await enviarPago(plin.trackingToken, { captura: png });
  assert.equal(conCaptura.status, 200, JSON.stringify(conCaptura.body));
  const tarjeta = (await llamarGestion(`pedidos/${plin.reference}`, "GET", encargadoA)).body;
  assert.equal(tarjeta.estadoPago, "por_confirmar");
  assert.equal(tarjeta.comprobante.codigo, null);
  assert.equal(tarjeta.comprobante.captura, true);
  const verCaptura = async cookie => comprobantes.GET(new NextRequest("http://localhost/api/v1/gestion/comprobantes/" + tarjeta.comprobante.id,
    { headers: cookie ? { cookie } : {} }), { params: Promise.resolve({ id: tarjeta.comprobante.id }) });
  const imagen = await verCaptura(encargadoA);
  assert.equal(imagen.status, 200);
  assert.equal(imagen.headers.get("content-type"), "image/webp");
  assert.equal((await sharp(Buffer.from(await imagen.arrayBuffer())).metadata()).format, "webp");
  assert.equal((await verCaptura(cocinaA)).status, 403);
  assert.equal((await verCaptura(duenoB)).status, 404);
  assert.equal((await verCaptura("")).status, 401);

  const cocina = (await llamarGestion(`pedidos/${plin.reference}`, "GET", cocinaA)).body;
  assert.ok(!("estadoPago" in cocina) && !("comprobante" in cocina), "Cocina no ve datos de pago.");
});

test("014 AC-03 · el comercio rechaza con motivo, el comprador reenvía y el comercio confirma", async () => {
  const yape = await pedido("yape");
  await enviarPago(yape.trackingToken, { codigo: "5550001" });
  const ref = yape.reference;
  assert.equal((await llamarGestion(`pedidos/${ref}/pago`, "POST", cocinaA, { decision: "confirmado" })).status, 403);
  assert.equal((await llamarGestion(`pedidos/${ref}/pago`, "POST", duenoB, { decision: "confirmado" })).status, 404);
  assert.equal((await llamarGestion(`pedidos/${ref}/pago`, "POST", encargadoA, { decision: "rechazado" })).status, 400);
  const rechazo = await llamarGestion(`pedidos/${ref}/pago`, "POST", encargadoA, { decision: "rechazado", motivo: "No encuentro la operación en Yape." });
  assert.equal(rechazo.status, 200, JSON.stringify(rechazo.body));
  const visto = await verSeguimiento(yape.trackingToken);
  assert.equal(visto.pago.estado, "rechazado");
  assert.equal(visto.pago.motivoRechazo, "No encuentro la operación en Yape.");
  assert.equal((await llamarGestion(`pedidos/${ref}/pago`, "POST", encargadoA, { decision: "rechazado", motivo: "Otra vez" })).body.code, "SIN_COMPROBANTE");

  // El código rechazado se puede corregir; uno nuevo vuelve a revisión.
  assert.equal((await enviarPago(yape.trackingToken, { codigo: "5550002" })).body.estadoPago, "por_confirmar");
  const ok = await llamarGestion(`pedidos/${ref}/pago`, "POST", duenoA, { decision: "confirmado" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await llamarGestion(`pedidos/${ref}/pago`, "POST", duenoA, { decision: "confirmado" })).body.code, "YA_CONFIRMADO");
  assert.equal((await enviarPago(yape.trackingToken, { codigo: "5550003" })).body.code, "YA_CONFIRMADO");
  assert.equal((await verSeguimiento(yape.trackingToken)).pago.estado, "confirmado");
  const { rows } = await base.pool.query(`SELECT p.operation_code, p.decision, p.reason, p.decided_by FROM payment_proofs p JOIN orders o ON o.id=p.order_id
    WHERE o.reference=$1 ORDER BY p.created_at`, [ref]);
  assert.deepEqual(rows.map(r => [r.operation_code, r.decision, r.decided_by]), [["5550001", "rechazado", "encargado.a"], ["5550002", "confirmado", "dueno.a"]]);

  // Pedido cancelado: no admite constancias.
  const cancelado = await pedido("plin");
  await avanzar(cancelado.reference, [[encargadoA, "rechazado", { motivo: "Sin stock" }]]);
  assert.equal((await enviarPago(cancelado.trackingToken, { codigo: "4440001" })).body.code, "PEDIDO_CERRADO");
});

test("014 AC-04 · cierre por estado de confirmación y cobro en el local", async () => {
  const antes = (await llamarGestion("resumen", "GET", duenoA)).body.pagosDigitales;
  // Sin constancia: el encargado ve el Yape en caja y registra el recojo.
  const enCaja = await pedido("yape");
  await avanzar(enCaja.reference, [[encargadoA, "confirmado"], [cocinaA, "en preparación"], [cocinaA, "listo"], [encargadoA, "recogido", { cobroConfirmado: true }]]);
  const { rows: [fila] } = await base.pool.query("SELECT payment_state, payment_confirmed_by FROM orders WHERE reference=$1", [enCaja.reference]);
  assert.deepEqual([fila.payment_state, fila.payment_confirmed_by], ["confirmado", "encargado.a"]);
  const sinConstancia = await pedido("plin");
  const despues = (await llamarGestion("resumen", "GET", duenoA)).body.pagosDigitales;
  assert.equal(despues.confirmado.cantidad - antes.confirmado.cantidad, 1);
  assert.equal(despues.confirmado.centimos - antes.confirmado.centimos, 800);
  assert.equal(despues.por_pagar.cantidad - antes.por_pagar.cantidad, 1);
  assert.ok(sinConstancia.reference);
  assert.equal((await llamarGestion("resumen", "GET", cocinaA)).status, 403);
});

test("014 AC-05 · liquidación: el Yape confirmado antes de entregar no se rinde; el cobrado en la puerta sí", async () => {
  const { opciones } = await opcionesEntrega(base.pool, "A1");
  const franja = opciones.find(o => o.disponibles >= 2);
  assert.ok(franja, "Hace falta una franja con dos cupos.");
  const entrega = { zona: franja.zona, franja: franja.franja, fecha: franja.fecha, direccion: "Jr. Ficticio 456" };
  const prepagado = await pedido("yape", { producto: "A-P01", entrega });
  await enviarPago(prepagado.trackingToken, { codigo: "8880001" });
  assert.equal((await llamarGestion(`pedidos/${prepagado.reference}/pago`, "POST", encargadoA, { decision: "confirmado" })).status, 200);
  const enPuerta = await pedido("plin", { producto: "A-P01", entrega });
  // La franja libre puede empezar más tarde según la hora en que corre la prueba (de madrugada, siempre).
  // Se lleva al inicio del día de hoy en Lima para que el retiro esté habilitado, como en 010 AC-03.
  await base.pool.query(`UPDATE delivery_trips SET service_date=(now() AT TIME ZONE 'America/Lima')::date, slot_start='00:00'
    WHERE order_id IN (SELECT id FROM orders WHERE reference = ANY($1))`, [[prepagado.reference, enPuerta.reference]]);

  for (const p of [prepagado, enPuerta]) {
    await avanzar(p.reference, [[encargadoA, "confirmado"], [cocinaA, "en preparación"], [cocinaA, "listo"]]);
    for (const estado of ["aceptado", "retirado", "entregado"]) await actuarOperador(base.pool, "aliado-demo", p.reference, { estado, intento: randomUUID() });
  }
  const viajes = (await viajesOperador(base.pool, "aliado-demo")).viajes;
  assert.equal(viajes.find(v => v.referencia === prepagado.reference).estadoPago, "confirmado");
  const { rows: [puerta] } = await base.pool.query("SELECT payment_state, payment_confirmed_by FROM orders WHERE reference=$1", [enPuerta.reference]);
  assert.deepEqual([puerta.payment_state, puerta.payment_confirmed_by], ["confirmado", "aliado-demo"], "El aliado cobró el Plin en la puerta.");

  const { rows: [{ dia }] } = await base.pool.query(`SELECT to_char(entregado_en AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS dia
    FROM entregas_para_liquidar WHERE referencia=$1`, [prepagado.reference]);
  const consulta = await liquidaciones.GET(new NextRequest("http://localhost/api/v1/liquidaciones?dia=" + dia, { headers: { cookie: duenoA } }));
  const periodo = await consulta.json();
  const lineaPre = periodo.pendientes.find(l => l.referencia === prepagado.reference);
  const lineaPuerta = periodo.pendientes.find(l => l.referencia === enPuerta.reference);
  assert.deepEqual([lineaPre.prepagado, lineaPre.esperado, lineaPre.saldo], [true, 0, 0]);
  assert.deepEqual([lineaPre.comercio, lineaPre.plataforma], [lineaPre.productos - lineaPre.comision, lineaPre.envio - lineaPre.operador + lineaPre.comision], "El reparto entre comercio y plataforma no cambia.");
  assert.deepEqual([lineaPuerta.prepagado, lineaPuerta.esperado], [false, lineaPuerta.productos + lineaPuerta.envio]);
});

test("014 AC-06 · la base fija el estado inicial y la coherencia del pago digital", async () => {
  const yape = await pedido("yape");
  const { rows: [o] } = await base.pool.query("SELECT payment_state, payment_confirmed_at FROM orders WHERE reference=$1", [yape.reference]);
  assert.deepEqual([o.payment_state, o.payment_confirmed_at], ["por_pagar", null]);
  await assert.rejects(base.pool.query("UPDATE orders SET payment_state=NULL WHERE reference=$1", [yape.reference]), /orders_pago_digital/);
  await assert.rejects(base.pool.query("UPDATE orders SET payment_state='confirmado' WHERE reference=$1", [yape.reference]), /orders_pago_confirmado/);
  const efectivo = await pedido("efectivo");
  await assert.rejects(base.pool.query("UPDATE orders SET payment_state='por_pagar' WHERE reference=$1", [efectivo.reference]), /orders_pago_digital/);
});
