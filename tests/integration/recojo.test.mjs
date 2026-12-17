import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants, migrate } from "../../scripts/db.mjs";
import { confirmOrder, openCart, resumeCart, reviewCart, trackOrder } from "../../src/compra-servidor/compras.ts";

let env;
let pool;
async function onConnection(work) {
  const client = await pool.connect();
  try { await work(client); } finally { client.release(); }
}
before(async () => {
  env = await baseTemporal();
  pool = env.pool;
  await onConnection(async client => {
    await migrate(client);
    await importMerchants(client, await demoMerchants(), false);
    await importMerchants(client, await demoMerchants(), true);
  });
});
after(async () => { if (env) await env.close(); });
async function start(branchId = "A1", direct = false) {
  const row = (await pool.query("SELECT direct_entry_token, market_entry_token FROM branches WHERE id=$1", [branchId])).rows[0];
  return openCart(pool, { branchId, entryToken: direct ? row.direct_entry_token : row.market_entry_token });
}
function item(productId = "A-P01", quantity = 1) { return { productId, quantity }; }
async function prepared(direct = false) {
  const { cartToken } = await start("A1", direct);
  const { revision } = await reviewCart(pool, { cartToken, items: [item()] });
  return { cartToken, revision, intento: randomUUID(), nombre: "Compradora prueba", contacto: "contacto ficticio" };
}

test("AC-01 / altas repetibles de borrador y protección de comercios publicados", async () => {
  const data = await demoMerchants();
  await onConnection(async client => {
    await importMerchants(client, data, true);
    await importMerchants(client, data, true);
    assert.equal((await client.query("SELECT count(*)::int n FROM merchants")).rows[0].n, 2);
    assert.equal((await client.query("SELECT count(*)::int n FROM products")).rows[0].n, 4);
    assert.equal((await client.query("SELECT count(*)::int n FROM staff")).rows[0].n, 4);
    const a = JSON.parse(JSON.stringify(data[0]));
    a.id = "D"; a.slug = "draft"; a.domain = "draft.test"; a.branch.id = "D1"; a.products = []; a.staff = [];
    await importMerchants(client, [a], false);
    a.name = "Borrador actualizado";
    await importMerchants(client, [a], true);
    a.name = "No sobrescribir una publicación";
    await importMerchants(client, [a], true);
    assert.equal((await client.query("SELECT name FROM merchants WHERE id='D'")).rows[0].name, "Borrador actualizado");
  });
});

test("AC-04, AC-11 / entrada reconocida, carrito de una sede y continuación", async () => {
  await assert.rejects(openCart(pool, { branchId: "A1", entrada: "web" }), { code: "DATOS_INVALIDOS" });
  const foreign = (await pool.query("SELECT direct_entry_token FROM branches WHERE id='B1'")).rows[0];
  await assert.rejects(openCart(pool,{ branchId: "A1", entryToken: foreign.direct_entry_token }), { code: "ENTRADA_INVALIDA" });
  const { cartToken, origin } = await start("A1", true);
  assert.equal(origin, "directo");
  await reviewCart(pool, { cartToken, items: [item()] });
  await assert.rejects(reviewCart(pool, { cartToken, items: [item(),item("B-P01")] }), { code: "PRODUCTO_INVALIDO" });
  const resumed = await resumeCart(pool, cartToken);
  assert.equal(resumed.totalCents, 4000);
  assert.equal(resumed.origin, "directo");
  assert.deepEqual(resumed.items.map(line => line.productId), ["A-P01"]);
});

test("AC-03, AC-05, AC-10 / origen, tasa y seguimiento privado", async () => {
  for (const direct of [true, false]) {
    const request = await prepared(direct);
    const confirmed = await confirmOrder(pool, { ...request, origen: direct ? "marketplace" : "directo" });
    const stored = (await pool.query("SELECT origin,rate_bps,status FROM orders WHERE reference=$1", [confirmed.reference])).rows[0];
    assert.deepEqual(stored, { origin: direct ? "directo" : "marketplace", rate_bps: direct ? 0 : 400, status: "recibido" });
    const tracked = await trackOrder(pool, confirmed.trackingToken);
    assert.equal(tracked.reference, confirmed.reference);
    assert.equal(tracked.address, "Calle Prueba 100");
    assert.equal(tracked.totalCents, 4000);
    assert.ok(!("buyer_contact" in tracked));
    await assert.rejects(trackOrder(pool, confirmed.reference), { code: "PEDIDO_DESCONOCIDO" });
  }
});

test("AC-07 / cambio del precio, aceptación expresa e histórico de tarifa", async () => {
  const original = await confirmOrder(pool, await prepared());
  const next = await prepared();
  await pool.query("UPDATE products SET price_cents=4200 WHERE id='A-P01'");
  await assert.rejects(confirmOrder(pool, next), error => error.code === "PRECIO_CAMBIO" && error.detail.totalCents === 4200);
  const revised = await reviewCart(pool, { cartToken: next.cartToken, items: [item()] });
  const accepted = await confirmOrder(pool, { ...next, revision: revised.revision, intento: randomUUID() });
  await pool.query("UPDATE merchants SET rate_bps=200,plan='Profesional' WHERE id='A'");
  const third = await confirmOrder(pool, await prepared());
  const amounts = async ref => (await pool.query("SELECT total_cents,rate_bps FROM orders WHERE reference=$1", [ref])).rows[0];
  assert.deepEqual(await amounts(original.reference), { total_cents: 4000, rate_bps: 400 });
  assert.deepEqual(await amounts(accepted.reference), { total_cents: 4200, rate_bps: 400 });
  assert.deepEqual(await amounts(third.reference), { total_cents: 4200, rate_bps: 200 });
  await pool.query("UPDATE products SET price_cents=4000 WHERE id='A-P01'");
  await pool.query("UPDATE merchants SET rate_bps=400,plan='Negocio' WHERE id='A'");
});

test("AC-08 / agotado rechazado y recuperación con otro producto", async () => {
  const request = await prepared();
  await pool.query("UPDATE products SET available=false WHERE id='A-P01'");
  await assert.rejects(confirmOrder(pool, request), error => error.code === "AGOTADO" && error.detail.productId === "A-P01");
  const updated = await reviewCart(pool,{ cartToken: request.cartToken, items: [item("A-P02")] });
  const ordered = await confirmOrder(pool,{ ...request, revision: updated.revision, intento: randomUUID() });
  assert.equal(ordered.totalCents, 800);
  await pool.query("UPDATE products SET available=true WHERE id='A-P01'");
});

test("AC-09 / reintentos concurrentes y respuesta perdida después de cambiar el catálogo", async () => {
  const request = await prepared();
  const [first, second] = await Promise.all([confirmOrder(pool, request), confirmOrder(pool, request)]);
  assert.deepEqual(first, second);
  await pool.query("UPDATE products SET price_cents=4200 WHERE id='A-P01'");
  assert.deepEqual(await confirmOrder(pool, request), first);
  await assert.rejects(confirmOrder(pool, { ...request, revision: randomUUID() }), { code: "INTENTO_DISTINTO" });
  const events = await pool.query("SELECT count(*)::int n FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.reference=$1", [first.reference]);
  assert.equal(events.rows[0].n, 1);
});
