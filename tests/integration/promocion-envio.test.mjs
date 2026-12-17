process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
// 027 · Envío gratis como promoción de la plataforma (Qatu Food paga el envío; el aliado y el comercio no cambian).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, reviewCart } from "../../src/compra-servidor/compras.ts";
import { cotizarEntrega, opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { promocionesVigentes } from "../../src/despacho/promocion.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const admin = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
const { consultar, registrar } = await import("../../src/liquidaciones/periodo.ts");
const { importes } = await import("../../src/liquidaciones/modelo.ts");
const { reporteAdmin } = await import("../../src/reportes/reportes.ts");
resolver.deregister();

let base, cookieAdmin, ensayo, operador;
const duenoA = { rol: "dueno", login: "dueno.a", sede: "A1", nombreSede: "Sede A1" };
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());

async function llamarAdmin(ruta, method = "GET", datos) {
  const headers = new Headers({ "x-forwarded-for": "10.27.0.1" });
  if (cookieAdmin) headers.set("cookie", cookieAdmin);
  if (datos !== undefined) headers.set("content-type", "application/json");
  const r = await admin[method](new NextRequest("http://localhost/api/v1/admin/" + ruta, { method, headers, body: datos === undefined ? undefined : JSON.stringify(datos) }),
    { params: Promise.resolve({ ruta: ruta.split("/").map(decodeURIComponent) }) });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie") };
}
const entrega = () => ({ zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 456" });
async function revisar(cantidad = 1) {
  const t = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { cartToken } = await openCart(base.pool, { branchId: "A1", entryToken: t.direct_entry_token });
  return { cartToken, rev: await reviewCart(base.pool, { cartToken, items: [{ productId: "A-P02", quantity: cantidad }], entrega: entrega() }) };
}
async function pedir(cantidad = 1) {
  const { cartToken, rev } = await revisar(cantidad);
  const ok = await confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000333" });
  const { rows: [viaje] } = await base.pool.query(`SELECT t.fee_cents, t.carrier_cents, t.promo_cents, t.promo_id::text, o.id AS pedido
    FROM delivery_trips t JOIN orders o ON o.id=t.order_id WHERE o.reference=$1`, [ok.reference]);
  return { rev, ok, viaje };
}
async function pausarTodas() {
  for (const p of (await llamarAdmin("promociones")).body.promociones.filter(x => x.activa))
    assert.equal((await llamarAdmin("promociones/" + p.id, "PATCH", { activa: false })).status, 200);
}

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
  operador = (await base.pool.query("SELECT carrier_cents FROM delivery_rules WHERE carrier_id='aliado-demo' AND slot='Ensayo local' AND zone='Centro'")).rows[0].carrier_cents;
  const login = await llamarAdmin("sesion", "POST", { login: "admin.ayp", password: "AdminLocal-003!" });
  cookieAdmin = login.cookie.split(";")[0];
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("027 AC-04 · /admin crea y pausa promociones de envío gratis, con validación y auditoría", async () => {
  const sinSesion = cookieAdmin; cookieAdmin = "";
  assert.equal((await llamarAdmin("promociones")).status, 401);
  cookieAdmin = sinSesion;
  const vacio = (await llamarAdmin("promociones")).body;
  assert.deepEqual(vacio.promociones, []);
  assert.ok(vacio.zonas.includes("Centro"));
  assert.equal(vacio.costoTotalCentimos, 0);
  const malos = [
    { nombre: "x", desde: hoy(), hasta: hoy() },
    { nombre: "Fechas", desde: hoy(), hasta: "2020-01-01" },
    { nombre: "Zona", zona: "Marte", desde: hoy(), hasta: hoy() },
    { nombre: "Tope", desde: hoy(), hasta: hoy(), topeCentimos: 0 },
    { nombre: "Fecha", desde: "2026-02-30", hasta: hoy() },
  ];
  for (const d of malos) assert.equal((await llamarAdmin("promociones", "POST", d)).status, 400, JSON.stringify(d));
  assert.equal((await llamarAdmin("promociones", "POST", { nombre: "Extra", desde: hoy(), hasta: hoy(), otro: 1 })).status, 400);
  const creada = await llamarAdmin("promociones", "POST", { nombre: "Lanzamiento", zona: "Centro", desde: hoy(), hasta: hoy(), minimoCentimos: 0, topeCentimos: null, presupuestoCentimos: null });
  assert.equal(creada.status, 201, JSON.stringify(creada.body));
  assert.equal((await llamarAdmin("promociones/" + creada.body.id, "PATCH", { activa: "no" })).status, 400);
  assert.equal((await llamarAdmin("promociones/999999", "PATCH", { activa: false })).status, 404);
  assert.equal((await llamarAdmin("promociones/" + creada.body.id, "PATCH", { activa: false })).status, 200);
  assert.deepEqual(await promocionesVigentes(base.pool), [], "Pausada, no aparece en la portada.");
  assert.equal((await llamarAdmin("promociones/" + creada.body.id, "PATCH", { activa: true })).status, 200);
  assert.deepEqual((await promocionesVigentes(base.pool)).map(p => p.nombre), ["Lanzamiento"]);
  const { rows } = await base.pool.query("SELECT accion, actor FROM admin_audit WHERE entidad='promocion' ORDER BY id");
  assert.deepEqual(rows.map(r => r.accion), ["promocion_creada", "promocion_pausada", "promocion_activada"]);
  assert.ok(rows.every(r => r.actor === "admin.ayp"));
});

test("027 AC-05 · con la promoción el comprador no paga envío; el aliado cobra completo y la liquidación lo registra como gasto de la plataforma", async () => {
  const { rev, ok, viaje } = await pedir();
  assert.equal(rev.envioCentimos, 0);
  assert.deepEqual(rev.envioPromocion, { nombre: "Lanzamiento", centimos: ensayo.envioCentimos, listaCentimos: ensayo.envioCentimos });
  assert.equal(rev.totalCents, rev.productosCentimos);
  assert.equal(ok.envioCentimos, 0);
  assert.deepEqual([viaje.fee_cents, viaje.carrier_cents, viaje.promo_cents], [0, operador, ensayo.envioCentimos]);
  assert.ok(viaje.promo_id);

  // Entrega y liquidación del día.
  await base.pool.query("UPDATE delivery_trips SET state='entregado', picked_up_at=now(), delivered_at=now() WHERE order_id=$1", [viaje.pedido]);
  const dia = hoy();
  const periodo = await consultar(base.pool, duenoA, dia);
  const linea = periodo.pendientes.find(l => l.referencia === ok.reference);
  assert.equal(linea.envio, 0);
  assert.equal(linea.promocion, ensayo.envioCentimos);
  assert.equal(linea.operador, operador, "El aliado cobra su tarifa completa.");
  assert.equal(linea.comercio, linea.productos - linea.comision, "El comercio no recibe descuento.");
  assert.equal(linea.plataforma, linea.comision - operador, "La plataforma absorbe el envío.");
  assert.equal(linea.esperado, linea.productos, "El repartidor solo cobra los productos.");
  for (const l of periodo.pendientes) await registrar(base.pool, duenoA, { dia, accion: "rendir", referencia: l.referencia, centimos: l.esperado });
  const listo = await consultar(base.pool, duenoA, dia);
  await registrar(base.pool, duenoA, { dia, accion: "cerrar", firma: listo.firma });
  const cerrado = await consultar(base.pool, duenoA, dia);
  assert.equal(importes(cerrado.cortes[0].lineas).promocion, ensayo.envioCentimos);
  const { rows: caja } = await base.pool.query("SELECT comercio, concepto, centimos FROM caja_plataforma WHERE referencia=$1", ["promo-envio:" + ok.reference]);
  assert.deepEqual(caja.map(c => [c.concepto, c.centimos]), [["promocion_envio", ensayo.envioCentimos]]);
  assert.ok(caja[0].comercio, "El gasto queda asociado al comercio del pedido.");
  const resumen = (await llamarAdmin("promociones")).body;
  assert.equal(resumen.costoTotalCentimos, ensayo.envioCentimos);
  assert.equal(resumen.promociones[0].pedidos, 1);
  const reporte = await reporteAdmin(base.pool, new URLSearchParams({ desde: dia, hasta: dia }));
  assert.deepEqual(reporte.envioGratis, { pedidos: 1, costoCentimos: ensayo.envioCentimos }, "Los reportes muestran el costo acumulado.");
});

test("027 AC-06 · tope por pedido, pedido mínimo y presupuesto total; un viaje cancelado libera presupuesto", async () => {
  await pausarTodas();
  const mitad = Math.floor(ensayo.envioCentimos / 2);
  // Tope por pedido: el comprador paga la diferencia.
  const tope = await llamarAdmin("promociones", "POST", { nombre: "Media", desde: hoy(), hasta: hoy(), topeCentimos: mitad });
  assert.equal(tope.status, 201);
  const conTope = await pedir();
  assert.equal(conTope.rev.envioCentimos, ensayo.envioCentimos - mitad);
  assert.deepEqual([conTope.viaje.fee_cents, conTope.viaje.promo_cents, conTope.viaje.carrier_cents], [ensayo.envioCentimos - mitad, mitad, operador]);
  await llamarAdmin("promociones/" + tope.body.id, "PATCH", { activa: false });

  // Pedido mínimo: un pedido pequeño no califica.
  const { rev: chico } = await revisar(1);
  const minimo = await llamarAdmin("promociones", "POST", { nombre: "Mínimo", desde: hoy(), hasta: hoy(), minimoCentimos: chico.productosCentimos + 1 });
  assert.equal((await revisar(1)).rev.envioCentimos, ensayo.envioCentimos);
  assert.equal((await revisar(2)).rev.envioCentimos, 0);
  await llamarAdmin("promociones/" + minimo.body.id, "PATCH", { activa: false });

  // Presupuesto: alcanza para un envío completo y medio.
  const presupuesto = ensayo.envioCentimos + mitad;
  const p = await llamarAdmin("promociones", "POST", { nombre: "Bolsa", desde: hoy(), hasta: hoy(), presupuestoCentimos: presupuesto });
  const uno = await pedir();
  const dos = await pedir();
  const tres = await pedir();
  assert.deepEqual([uno.viaje.promo_cents, dos.viaje.promo_cents, tres.viaje.promo_cents], [ensayo.envioCentimos, mitad, 0]);
  assert.equal(tres.viaje.promo_id, null);
  // Una cotización vigente que pierde la promoción obliga a revisar de nuevo.
  const pendiente = await revisar();
  assert.equal(pendiente.rev.envioCentimos, ensayo.envioCentimos);
  await base.pool.query("UPDATE delivery_trips SET state='cancelado' WHERE order_id=$1", [uno.viaje.pedido]);
  await assert.rejects(confirmOrder(base.pool, { cartToken: pendiente.cartToken, revision: pendiente.rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000333" }),
    { code: "TARIFA_CAMBIO" });
  const cuatro = await pedir();
  assert.equal(cuatro.viaje.promo_cents, ensayo.envioCentimos, "El viaje cancelado devolvió su parte al presupuesto.");
  const fila = (await llamarAdmin("promociones")).body.promociones.find(x => x.id === p.body.id);
  assert.equal(fila.comprometidoCentimos, presupuesto);
  // La base de datos rechaza un viaje con promoción sin su referencia.
  await assert.rejects(base.pool.query("UPDATE delivery_trips SET promo_id=NULL WHERE order_id=$1", [dos.viaje.pedido]), /delivery_trips_promo_check/);
});

test("027 AC-07 · los despachos de ventas externas del comercio no reciben la promoción", async () => {
  const q = await cotizarEntrega(base.pool, "A1", entrega());
  assert.equal(q.promocion, null);
  assert.equal(q.envioCentimos, ensayo.envioCentimos);
});
