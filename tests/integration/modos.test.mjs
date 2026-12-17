process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
// 028 · Modos de uso: turno del repartidor (disponible / no disponible) con su efecto en delivery y Envíos,
// lo hecho hoy por el repartidor y el resumen con indicadores de /admin.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
const operador = await import("../../src/despacho/operador.ts");
const envios = await import("../../src/envios/envios.ts");
const rutaOperador = await import("../../src/app/api/v1/operador/[...ruta]/route.ts");
const admin = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
resolver.deregister();

const ALIADO = "aliado-demo";
let base, ensayo, cookieAdmin, cookieAliado;

async function llamar(modulo, prefijo, cookie, ruta, method = "GET", datos) {
  const headers = new Headers({ "x-forwarded-for": "10.28.1.1" });
  if (cookie) headers.set("cookie", cookie);
  if (datos !== undefined) headers.set("content-type", "application/json");
  const r = await modulo[method](new NextRequest("http://localhost/api/v1/" + prefijo + "/" + ruta, { method, headers, body: datos === undefined ? undefined : JSON.stringify(datos) }),
    { params: Promise.resolve({ ruta: ruta.split("/") }) });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie") };
}
const llamarAliado = (ruta, method, datos) => llamar(rutaOperador, "operador", cookieAliado, ruta, method, datos);
const llamarAdmin = (ruta, method, datos) => llamar(admin, "admin", cookieAdmin, ruta, method, datos);

async function pedidoConReparto() {
  const t = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { cartToken } = await openCart(base.pool, { branchId: "A1", entryToken: t.direct_entry_token });
  const rev = await reviewCart(base.pool, { cartToken, items: [{ productId: "A-P02", quantity: 1 }],
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 321" } });
  return confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000555" });
}
const actuar = (ref, estado) => operador.actuarOperador(base.pool, ALIADO, ref, { estado, intento: randomUUID() });
const envio = () => ({ intento: randomUUID(), remitente: "Remitente Ficticio", contactoRemitente: "966000111", direccionOrigen: "Jr. Ficticio 100",
  origen: { lat: -13.1601, lng: -74.2251 }, destinatario: "Destinatario Ficticio", contactoDestinatario: "966000222", direccionDestino: "Av. Ensayo 200",
  destino: { lat: -13.1750, lng: -74.2100 }, descripcion: "Llaves y un libro", tamano: "pequeno", medioPago: "efectivo", declaraPermitido: true });

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
  cookieAdmin = (await llamarAdmin("sesion", "POST", { login: "admin.ayp", password: "AdminLocal-003!" })).cookie.split(";")[0];
  cookieAliado = (await llamarAliado("sesion", "POST", { login: "operador.local", password: "AliadoLocal-002!" })).cookie.split(";")[0];
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("028 AC-01 · el repartidor pasa a «no disponible»: sin delivery ni Envíos nuevos; lo que está en curso sigue", async () => {
  const sinSesion = await llamar(rutaOperador, "operador", null, "turno");
  assert.equal(sinSesion.status, 401);
  const inicial = await llamarAliado("turno");
  assert.equal(inicial.status, 200);
  assert.equal(inicial.body.disponible, true);
  assert.equal((await llamarAliado("turno", "POST", { disponible: "no" })).status, 400);
  assert.equal((await llamarAliado("turno", "POST", { disponible: false, extra: 1 })).status, 400);

  const enCurso = await pedidoConReparto();
  await actuar(enCurso.reference, "aceptado");

  const apagado = await llamarAliado("turno", "POST", { disponible: false });
  assert.equal(apagado.status, 200);
  assert.equal(apagado.body.disponible, false);
  assert.ok(apagado.body.desde);
  assert.deepEqual((await opcionesEntrega(base.pool, "A1")).opciones, [], "sin repartidor en turno la sede no ofrece delivery");
  assert.equal((await envios.condicionesEnvio(base.pool)).enTurno, false);
  await assert.rejects(envios.solicitarEnvio(base.pool, envio()), e => e.status === 503 && e.code === "SIN_ALIADO");
  // El viaje aceptado antes de salir de turno se puede terminar.
  await base.pool.query("UPDATE orders SET status='listo' WHERE reference=$1", [enCurso.reference]);
  await actuar(enCurso.reference, "retirado");
  await actuar(enCurso.reference, "entregado");

  // Repetir el mismo estado no crea otro evento.
  await llamarAliado("turno", "POST", { disponible: false });
  const encendido = await llamarAliado("turno", "POST", { disponible: true });
  assert.equal(encendido.body.disponible, true);
  assert.ok((await opcionesEntrega(base.pool, "A1")).opciones.length > 0);
  assert.equal((await envios.condicionesEnvio(base.pool)).enTurno, true);
  const { rows } = await base.pool.query("SELECT on_shift FROM delivery_shift_events WHERE carrier_id=$1 ORDER BY id", [ALIADO]);
  assert.deepEqual(rows.map(r => r.on_shift), [false, true]);
});

test("028 AC-02 · lo hecho hoy: viajes y Envíos entregados, ganancia del repartidor y efectivo que lleva", async () => {
  const antes = (await llamarAliado("turno")).body.hoy;
  const p = await pedidoConReparto();
  await actuar(p.reference, "aceptado");
  await base.pool.query("UPDATE orders SET status='listo' WHERE reference=$1", [p.reference]);
  await actuar(p.reference, "retirado");
  await actuar(p.reference, "entregado");
  const viaje = (await operador.viajesOperador(base.pool, ALIADO)).viajes.find(v => v.referencia === p.reference);
  assert.ok(viaje.gananciaCentimos > 0);
  assert.ok(viaje.solicitadoEn);

  const e = await envios.solicitarEnvio(base.pool, envio());
  for (const estado of ["aceptado", "recogido", "entregado"]) await envios.actuarEnvio(base.pool, ALIADO, e.referencia, { estado, intento: randomUUID() });
  const { rows: [fila] } = await base.pool.query("SELECT carrier_cents, fee_cents FROM parcels WHERE reference=$1", [e.referencia]);

  const hoy = (await llamarAliado("turno")).body.hoy;
  assert.equal(hoy.viajes, antes.viajes + 1);
  assert.equal(hoy.envios, antes.envios + 1);
  assert.equal(hoy.gananciaCentimos, antes.gananciaCentimos + viaje.gananciaCentimos + fila.carrier_cents);
  assert.equal(hoy.efectivoCentimos, antes.efectivoCentimos + viaje.totalCentimos + fila.fee_cents);
});

test("028 AC-03 · /admin: resumen del día con indicadores, solo cifras y con sesión", async () => {
  const guardada = cookieAdmin; cookieAdmin = null;
  assert.equal((await llamarAdmin("resumen")).status, 401);
  cookieAdmin = guardada;
  const r = await llamarAdmin("resumen");
  assert.equal(r.status, 200);
  const { pedidos, semana, comercios, reparto, envios: e } = r.body;
  const { rows: [real] } = await base.pool.query(`SELECT count(*)::int AS total,
      coalesce(sum(total_cents) FILTER (WHERE status NOT IN ('rechazado','cancelado')),0)::int AS ventas
    FROM orders WHERE (created_at AT TIME ZONE 'America/Lima')::date=(now() AT TIME ZONE 'America/Lima')::date`);
  assert.equal(pedidos.total, real.total);
  assert.equal(pedidos.ventasCentimos, real.ventas);
  assert.ok(pedidos.total >= 2);
  assert.equal(semana.length, 7);
  assert.equal(semana.at(-1).ventasCentimos, real.ventas);
  assert.ok(comercios.publicados > 0 && comercios.sedes >= comercios.publicados);
  assert.equal(reparto.enTurno, reparto.aliados);
  assert.ok(reparto.entregadosHoy >= 2);
  assert.ok(e.hoy >= 1);
  assert.equal(typeof r.body.reclamacionesAbiertas, "number");
  const texto = JSON.stringify(r.body);
  assert.ok(!texto.includes("Compra Ficticia") && !texto.includes("966000555"), "el resumen no expone compradores");
});
