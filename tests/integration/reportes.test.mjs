process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, reviewCart } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { actuarOperador } from "../../src/despacho/operador.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const reportes = await import("../../src/reportes/reportes.ts");
resolver.deregister();

let base, ensayo, comercioA, slugA;
const personal = (rol, comercio = comercioA) => ({ login: rol + ".a", rol, sede: "A1", comercio, slug: slugA });
const p = obj => new URLSearchParams(obj);

async function pedido({ canal = "direct", delivery = false, medio, items = [{ productId: "A-P02", quantity: 1 }] } = {}) {
  const columna = canal === "direct" ? "direct_entry_token" : "market_entry_token";
  const t = (await base.pool.query(`SELECT ${columna} AS token FROM branches WHERE id='A1'`)).rows[0];
  const { cartToken } = await openCart(base.pool, { branchId: "A1", entryToken: t.token });
  const rev = await reviewCart(base.pool, { cartToken, items, ...(medio ? { medioPago: medio } : {}),
    ...(delivery ? { entrega: { zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 321" } } : {}) });
  return confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000555" });
}
async function cerrar(ref, estado = "recogido", cuando = "now()") {
  const { rows: [o] } = await base.pool.query("UPDATE orders SET status=$2 WHERE reference=$1 RETURNING id", [ref, estado]);
  await base.pool.query(`INSERT INTO order_events(order_id,status,actor,created_at) VALUES($1,$2,'ensayo',${cuando})`, [o.id, estado]);
}
async function entregar(ref) {
  const actuar = estado => actuarOperador(base.pool, "aliado-demo", ref, { estado, intento: randomUUID(), ...(estado === "entregado" ? { cobroConfirmado: true } : {}) });
  await actuar("aceptado");
  await base.pool.query("UPDATE orders SET status='listo' WHERE reference=$1", [ref]);
  await actuar("retirado");
  await actuar("entregado");
}

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
  ({ rows: [{ merchant_id: comercioA, slug: slugA }] } = await base.pool.query("SELECT b.merchant_id, m.slug FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.id='A1'"));
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("019 AC-01 · totales y desgloses de los pedidos cerrados del día", async () => {
  const web = await pedido({ items: [{ productId: "A-P02", quantity: 2 }] });
  await cerrar(web.reference);
  const vitrina = await pedido({ canal: "marketplace", medio: "yape" });
  await cerrar(vitrina.reference);
  const casa = await pedido({ delivery: true });
  await entregar(casa.reference);
  const anulado = await pedido();
  await base.pool.query("UPDATE orders SET status='cancelado' WHERE reference=$1", [anulado.reference]);
  const ayer = await pedido();
  await cerrar(ayer.reference, "recogido", "now() - interval '1 day'");

  const r = await reportes.reporteComercio(base.pool, personal("dueno"), p({}));
  const { rows: ordenes } = await base.pool.query("SELECT reference, total_cents, rate_bps FROM orders WHERE reference = ANY($1)", [[web.reference, vitrina.reference, casa.reference]]);
  const total = ref => ordenes.find(o => o.reference === ref).total_cents;
  const { rows: [viaje] } = await base.pool.query("SELECT fee_cents FROM delivery_trips t JOIN orders o ON o.id=t.order_id WHERE o.reference=$1", [casa.reference]);
  const tasa = ordenes.find(o => o.reference === vitrina.reference).rate_bps;
  assert.equal(r.totales.pedidos, 3);
  assert.equal(r.totales.productosCentimos, total(web.reference) + total(vitrina.reference) + total(casa.reference));
  assert.equal(r.totales.enviosCentimos, viaje.fee_cents);
  assert.equal(r.totales.comisionCentimos, Math.round(total(vitrina.reference) * tasa / 10000), "Solo la vitrina paga comisión.");
  assert.equal(r.totales.ticketPromedioCentimos, Math.round(r.totales.productosCentimos / 3));
  assert.equal(r.anulados, 1);
  assert.deepEqual(r.porCanal.map(c => [c.nombre, c.pedidos]).sort(), [["vitrina", 1], ["web propia", 2]]);
  assert.deepEqual(r.porModalidad.map(c => [c.nombre, c.pedidos]).sort(), [["delivery", 1], ["recojo", 2]]);
  assert.deepEqual(r.porMedio.map(c => [c.nombre, c.pedidos]).sort(), [["efectivo", 2], ["yape", 1]]);
  assert.equal(r.porDia.length, 1);
  assert.equal(r.platos[0].unidades, 4, "2 + 1 + 1 unidades del mismo plato.");
  const ayerReporte = await reportes.reporteComercio(base.pool, personal("dueno"), p({ desde: r.desde, hasta: r.desde }));
  assert.equal(ayerReporte.totales.pedidos, 3, "El pedido cerrado ayer no entra en el rango de hoy.");
});

test("019 AC-02 · solo el dueño, con rango válido y sedes propias", async () => {
  for (const rol of ["encargado", "cocina"]) await assert.rejects(reportes.reporteComercio(base.pool, personal(rol), p({})), { status: 403 });
  for (const rango of [{ desde: "2026-12-06", hasta: "2026-12-01" }, { desde: "2026-01-01", hasta: "2026-12-06" }, { desde: "2026-02-30" }, { desde: "hoy" }])
    await assert.rejects(reportes.reporteComercio(base.pool, personal("dueno"), p(rango)), { codigo: "RANGO_INVALIDO" });
  assert.equal((await reportes.reporteComercio(base.pool, personal("dueno"), p({ filtroSede: "A1" }))).sede, "A1");
  await assert.rejects(reportes.reporteComercio(base.pool, personal("dueno"), p({ filtroSede: "B1" })), { status: 403 });
  assert.equal((await reportes.reporteComercio(base.pool, personal("dueno", "otro-comercio"), p({}))).totales.pedidos, 0);
});

test("019 AC-03 · CSV sin datos del comprador y resumen de la plataforma", async () => {
  const { nombre, contenido } = await reportes.csvComercio(base.pool, personal("dueno"), p({}));
  assert.match(nombre, /^ventas-.+\.csv$/);
  assert.ok(contenido.startsWith("﻿fecha;hora;referencia;sede;canal;modalidad;medio_pago;productos_soles;envio_soles;comision_ayp_soles\r\n"));
  const filas = contenido.trim().split("\r\n").slice(1);
  assert.equal(filas.length, 3);
  assert.match(filas[0], /^\d{4}-\d{2}-\d{2};\d{2}:\d{2};[^;]+;A1;[^;]+;(recojo|delivery);\w+;\d+\.\d{2};\d+\.\d{2};\d+\.\d{2}$/);
  assert.ok(!contenido.includes("Compra Ficticia") && !contenido.includes("966000555"));
  await assert.rejects(reportes.csvComercio(base.pool, personal("encargado"), p({})), { status: 403 });
  const admin = await reportes.reporteAdmin(base.pool, p({}));
  assert.equal(admin.totales.pedidos, 3);
  assert.deepEqual(admin.comercios.map(c => [c.comercio, c.pedidos]), [[comercioA, 3]]);
});
