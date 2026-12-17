process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { depurar } from "../../scripts/depurar-posiciones.mjs";
import { confirmOrder, openCart, reviewCart } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { actuarOperador, viajesOperador } from "../../src/despacho/operador.ts";
import { registrarPosicion } from "../../src/despacho/posicion.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const seguimiento = await import("../../src/app/api/v1/seguimiento/[token]/route.ts");
resolver.deregister();

let base, ensayo;
const DESTINO = { lat: -13.175, lng: -74.21 };
const ALIADO = "aliado-demo";

async function pedidoConReparto(punto = DESTINO) {
  const t = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { cartToken } = await openCart(base.pool, { branchId: "A1", entryToken: t.direct_entry_token });
  const rev = await reviewCart(base.pool, { cartToken, items: [{ productId: "A-P02", quantity: 1 }],
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 321", ...(punto ? { punto } : {}) } });
  return confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000555" });
}
const actuar = (ref, estado) => actuarOperador(base.pool, ALIADO, ref, { estado, intento: randomUUID(), motivo: estado === "incidencia" ? "Ensayo" : undefined });
async function verSeguimiento(token) {
  const r = await seguimiento.GET(new Request("http://localhost/api/v1/seguimiento/" + token), { params: Promise.resolve({ token }) });
  assert.equal(r.status, 200);
  return r.json();
}
async function enCamino() {
  const p = await pedidoConReparto();
  await actuar(p.reference, "aceptado");
  await base.pool.query("UPDATE orders SET status='listo' WHERE reference=$1", [p.reference]);
  await actuar(p.reference, "retirado");
  return p;
}

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("017 AC-01 · el aliado comparte su ubicación solo en un viaje propio aceptado o en camino", async () => {
  const p = await pedidoConReparto();
  await assert.rejects(registrarPosicion(base.pool, ALIADO, p.reference, { lat: -13.16, lng: -74.22 }), { code: "VIAJE_NO_EN_CURSO" });
  await assert.rejects(registrarPosicion(base.pool, "otro-aliado", p.reference, { lat: -13.16, lng: -74.22 }), { code: "VIAJE_DESCONOCIDO" });
  await actuar(p.reference, "aceptado");
  await assert.rejects(registrarPosicion(base.pool, ALIADO, p.reference, { lat: "x", lng: 1 }), { code: "UBICACION_INVALIDA" });
  await assert.rejects(registrarPosicion(base.pool, ALIADO, p.reference, { lat: -12.05, lng: -77.04 }), { code: "UBICACION_IMPROBABLE" }, "Lima está a más de 60 km de la sede.");
  assert.deepEqual(await registrarPosicion(base.pool, ALIADO, p.reference, { lat: -13.161, lng: -74.224, precisionM: 12.4 }), { guardada: true });
  assert.deepEqual(await registrarPosicion(base.pool, ALIADO, p.reference, { lat: -13.162, lng: -74.223 }), { guardada: false }, "Un punto cada 5 s como máximo.");
  const { rows } = await base.pool.query("SELECT accuracy_m FROM delivery_positions p JOIN orders o ON o.id=p.order_id WHERE o.reference=$1", [p.reference]);
  assert.deepEqual(rows, [{ accuracy_m: 12 }]);
  const viaje = (await viajesOperador(base.pool, ALIADO)).viajes.find(v => v.referencia === p.reference);
  assert.deepEqual(viaje.destinoPunto, DESTINO, "El aliado ve el punto marcado por el comprador.");
  // Aceptado pero todavía no en camino: el comprador no ve al repartidor.
  assert.equal((await verSeguimiento(p.trackingToken)).enVivo, undefined);
});

test("017 AC-02 · el comprador ve el último punto solo mientras el pedido está en camino y si es reciente", async () => {
  const p = await enCamino();
  assert.equal((await verSeguimiento(p.trackingToken)).enVivo, undefined, "Sin puntos todavía.");
  await registrarPosicion(base.pool, ALIADO, p.reference, { lat: -13.165, lng: -74.218 });
  const vivo = (await verSeguimiento(p.trackingToken)).enVivo;
  assert.deepEqual(vivo.repartidor, { lat: -13.165, lng: -74.218 });
  assert.deepEqual(vivo.destino, DESTINO);
  assert.deepEqual(vivo.sede, { lat: -13.16, lng: -74.225 });
  assert.ok(vivo.faltanM > 1000 && vivo.faltanM < 2500, "faltan " + vivo.faltanM);
  // Un punto de más de 10 minutos deja de mostrarse.
  await base.pool.query("UPDATE delivery_positions p SET recorded_at=now()-interval '11 minutes' FROM orders o WHERE o.id=p.order_id AND o.reference=$1", [p.reference]);
  assert.equal((await verSeguimiento(p.trackingToken)).enVivo, undefined);
  await registrarPosicion(base.pool, ALIADO, p.reference, { lat: -13.17, lng: -74.214 });
  assert.ok((await verSeguimiento(p.trackingToken)).enVivo);
  // Entregado: desaparece y no admite más puntos.
  await actuar(p.reference, "entregado");
  assert.equal((await verSeguimiento(p.trackingToken)).enVivo, undefined);
  await assert.rejects(registrarPosicion(base.pool, ALIADO, p.reference, { lat: -13.17, lng: -74.214 }), { code: "VIAJE_NO_EN_CURSO" });
  // Sin punto marcado por el comprador, se muestra el repartidor sin distancia restante.
  const sinPunto = await pedidoConReparto(null);
  await actuar(sinPunto.reference, "aceptado");
  await base.pool.query("UPDATE orders SET status='listo' WHERE reference=$1", [sinPunto.reference]);
  await actuar(sinPunto.reference, "retirado");
  await registrarPosicion(base.pool, ALIADO, sinPunto.reference, { lat: -13.165, lng: -74.218 });
  const v2 = (await verSeguimiento(sinPunto.trackingToken)).enVivo;
  assert.deepEqual([v2.destino, v2.faltanM], [null, null]);
});

test("017 AC-03 · retención: 24 h tras cerrar el viaje y nunca más de 48 h", async () => {
  await base.pool.query("DELETE FROM delivery_positions");
  const cerrado = await enCamino();
  await registrarPosicion(base.pool, ALIADO, cerrado.reference, { lat: -13.165, lng: -74.218 });
  await actuar(cerrado.reference, "entregado");
  const largo = await enCamino();
  await registrarPosicion(base.pool, ALIADO, largo.reference, { lat: -13.166, lng: -74.217 });
  assert.equal(await depurar(base.pool, true), 0, "Recién cerrado: se conserva.");
  await base.pool.query(`UPDATE delivery_trips t SET delivered_at=now()-interval '25 hours' FROM orders o WHERE o.id=t.order_id AND o.reference=$1`, [cerrado.reference]);
  await base.pool.query(`UPDATE delivery_positions p SET recorded_at=now()-interval '26 hours' FROM orders o WHERE o.id=p.order_id AND o.reference=$1`, [cerrado.reference]);
  await base.pool.query(`UPDATE delivery_positions p SET recorded_at=now()-interval '30 hours' FROM orders o WHERE o.id=p.order_id AND o.reference=$1`, [largo.reference]);
  assert.equal(await depurar(base.pool, true), 1, "El viaje en curso de 30 h todavía no supera las 48 h.");
  assert.equal(await depurar(base.pool), 1);
  await base.pool.query("UPDATE delivery_positions SET recorded_at=now()-interval '49 hours'");
  assert.equal(await depurar(base.pool), 1);
  assert.equal((await base.pool.query("SELECT count(*)::int AS n FROM delivery_positions")).rows[0].n, 0);
});
