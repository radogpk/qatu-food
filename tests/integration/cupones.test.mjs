process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, reviewCart, trackOrder } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const cupones = await import("../../src/cupones/cupones.ts");
const turno = await import("../../src/gestion/turno.ts");
resolver.deregister();

let base, ensayo, comercioA, comercioB;
const personal = (rol, comercio = comercioA) => ({ login: rol + ".a", rol, sede: "A1", comercio, slug: "x" });
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
const vigencia = { desde: hoy, hasta: "2099-12-31" };

async function carrito({ canal = "direct", branch = "A1", items = [{ productId: "A-P01", quantity: 1 }], cupon, delivery = false } = {}) {
  const columna = canal === "direct" ? "direct_entry_token" : "market_entry_token";
  const t = (await base.pool.query(`SELECT ${columna} AS token FROM branches WHERE id=$1`, [branch])).rows[0];
  const { cartToken } = await openCart(base.pool, { branchId: branch, entryToken: t.token });
  const rev = await reviewCart(base.pool, { cartToken, items, ...(cupon ? { cupon } : {}),
    ...(delivery ? { entrega: { zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 321" } } : {}) });
  return { cartToken, rev };
}
const confirmar = ({ cartToken, rev }, contacto = "966000555", intento = randomUUID()) =>
  confirmOrder(base.pool, { cartToken, revision: rev.revision, intento, nombre: "Compra Ficticia", contacto });

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
  ({ rows: [{ merchant_id: comercioA }] } = await base.pool.query("SELECT merchant_id FROM branches WHERE id='A1'"));
  ({ rows: [{ merchant_id: comercioB }] } = await base.pool.query("SELECT merchant_id FROM branches WHERE id='B1'"));
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("020 AC-01 · el dueño crea, valida y pausa cupones", async () => {
  const dueno = personal("dueno");
  await cupones.crearCupon(base.pool, dueno, { codigo: "Bienvenida10", tipo: "porcentaje", valor: 10, minimoCentimos: 1000, ...vigencia });
  await cupones.crearCupon(base.pool, dueno, { codigo: "MENOS5", tipo: "monto", valor: 500, usosMaximos: 1, ...vigencia });
  await cupones.crearCupon(base.pool, dueno, { codigo: "GRANDE", tipo: "monto", valor: 50000, ...vigencia });
  await cupones.crearCupon(base.pool, dueno, { codigo: "VIEJO", tipo: "monto", valor: 100, desde: "2025-01-01", hasta: "2025-01-31" });
  await cupones.crearCupon(base.pool, personal("dueno", comercioB), { codigo: "OTRO", tipo: "monto", valor: 100, ...vigencia });
  await assert.rejects(cupones.crearCupon(base.pool, dueno, { codigo: "bienvenida10", tipo: "monto", valor: 100, ...vigencia }), { codigo: "CUPON_DUPLICADO" });
  await assert.rejects(cupones.crearCupon(base.pool, dueno, { codigo: "MITAD", tipo: "porcentaje", valor: 60, ...vigencia }), { codigo: "VALOR_INVALIDO" });
  await assert.rejects(cupones.crearCupon(base.pool, dueno, { codigo: "FECHAS", tipo: "monto", valor: 100, desde: "2026-12-10", hasta: "2026-12-01" }), { codigo: "VIGENCIA_INVALIDA" });
  await assert.rejects(cupones.crearCupon(base.pool, dueno, { codigo: "X!", tipo: "monto", valor: 100, ...vigencia }), { codigo: "CUPON_INVALIDO" });
  await assert.rejects(cupones.crearCupon(base.pool, personal("encargado"), { codigo: "NOPUEDE", tipo: "monto", valor: 100, ...vigencia }), { status: 403 });
  const lista = (await cupones.listarCupones(base.pool, dueno)).cupones;
  assert.deepEqual(lista.map(c => c.codigo).sort(), ["BIENVENIDA10", "GRANDE", "MENOS5", "VIEJO"]);
  const grande = lista.find(c => c.codigo === "GRANDE");
  await cupones.cambiarCupon(base.pool, dueno, grande.id, { activo: false });
  await assert.rejects(carrito({ cupon: "GRANDE" }), { code: "CUPON_INVALIDO" });
  await cupones.cambiarCupon(base.pool, dueno, grande.id, { activo: true });
  await assert.rejects(cupones.cambiarCupon(base.pool, personal("dueno", comercioB), grande.id, { activo: false }), { status: 404 });
});

test("020 AC-02 · la revisión descuenta solo productos y valida el código", async () => {
  const sin = (await carrito({ delivery: true })).rev;
  const con = (await carrito({ delivery: true, cupon: " bienvenida-10 " })).rev;
  assert.equal(con.cupon.codigo, "BIENVENIDA10");
  assert.equal(con.cupon.descuentoCentimos, Math.round(sin.productosCentimos * 0.1));
  assert.equal(con.productosCentimos, sin.productosCentimos - con.cupon.descuentoCentimos);
  assert.equal(con.envioCentimos, sin.envioCentimos, "El envío no se descuenta.");
  assert.equal(con.totalCents, sin.totalCents - con.cupon.descuentoCentimos);
  await assert.rejects(carrito({ items: [{ productId: "A-P02", quantity: 1 }], cupon: "BIENVENIDA10" }), { code: "MINIMO_NO_ALCANZADO" });
  await assert.rejects(carrito({ cupon: "VIEJO" }), { code: "CUPON_VENCIDO" });
  await assert.rejects(carrito({ cupon: "OTRO" }), { code: "CUPON_INVALIDO" });
  await assert.rejects(carrito({ cupon: "NOEXISTE" }), { code: "CUPON_INVALIDO" });
  const todo = (await carrito({ items: [{ productId: "A-P02", quantity: 1 }], cupon: "GRANDE" })).rev;
  assert.equal(todo.productosCentimos, 0);
  assert.equal(todo.totalCents, 0);
});

test("020 AC-03 · la confirmación canjea una vez por contacto, respeta los usos y la comisión", async () => {
  const c = await carrito({ canal: "market", cupon: "BIENVENIDA10" });
  const intento = randomUUID();
  const pedido = await confirmar(c, "966 111 222", intento);
  const again = await confirmar(c, "966 111 222", intento);
  assert.equal(again.reference, pedido.reference, "El reintento es idempotente.");
  const { rows: [o] } = await base.pool.query(`SELECT o.total_cents, o.discount_cents, o.rate_bps,
      (SELECT count(*)::int FROM coupon_redemptions r WHERE r.order_id=o.id) AS canjes FROM orders o WHERE reference=$1`, [pedido.reference]);
  assert.equal(o.discount_cents, c.rev.cupon.descuentoCentimos);
  assert.equal(o.total_cents, c.rev.productosCentimos);
  assert.equal(o.canjes, 1);
  assert.equal((await trackOrder(base.pool, pedido.trackingToken)).descuentoCentimos, o.discount_cents);
  await assert.rejects(confirmar(await carrito({ cupon: "BIENVENIDA10" }), "+51 966111222"), { code: "CUPON_YA_USADO" });

  const primero = await carrito({ cupon: "MENOS5" });
  const segundo = await carrito({ cupon: "MENOS5" });
  await confirmar(primero, "966000001");
  await assert.rejects(confirmar(segundo, "966000002"), { code: "CUPON_AGOTADO" });
  const { rows: [m] } = await base.pool.query("SELECT uses FROM coupons WHERE code='MENOS5'");
  assert.equal(m.uses, 1);

  // La comisión de la vitrina se calcula sobre el importe descontado al cerrar.
  const { rows: [ord] } = await base.pool.query("SELECT id FROM orders WHERE reference=$1", [pedido.reference]);
  for (const estado of ["confirmado", "en preparación", "listo"]) await base.pool.query("UPDATE orders SET status=$2 WHERE id=$1", [ord.id, estado]);
  {
    await turno.aplicarEstado({ login: "dueno.a", rol: "dueno", sede: "A1", comercio: comercioA, slug: "x" }, pedido.reference, { estado: "recogido", cobroConfirmado: true });
    const { rows: [l] } = await base.pool.query("SELECT amount_cents FROM ledger WHERE order_id=$1 AND kind='comision'", [ord.id]);
    assert.equal(Number(l.amount_cents), Math.round(o.total_cents * o.rate_bps / 10000));
  }
});
