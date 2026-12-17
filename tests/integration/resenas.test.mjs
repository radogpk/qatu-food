process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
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
const resenas = await import("../../src/resenas/resenas.ts");
resolver.deregister();

let base, ensayo, comercioA;
const huella = token => createHash("sha256").update(token).digest("hex");
const ADMIN = { id: "admin-ensayo", login: "admin.ensayo" };
const personal = (rol, comercio) => ({ login: rol + ".a", rol, sede: "A1", comercio });

async function pedido({ delivery = false } = {}) {
  const t = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { cartToken } = await openCart(base.pool, { branchId: "A1", entryToken: t.direct_entry_token });
  const rev = await reviewCart(base.pool, { cartToken, items: [{ productId: "A-P02", quantity: 1 }],
    ...(delivery ? { entrega: { zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 321" } } : {}) });
  return confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000555" });
}
async function cerrar(p, estado = "recogido", haceDias = 0) {
  const { rows: [o] } = await base.pool.query("UPDATE orders SET status=$2 WHERE reference=$1 RETURNING id", [p.reference, estado]);
  await base.pool.query("INSERT INTO order_events(order_id,status,actor,created_at) VALUES($1,$2,'ensayo',now() - make_interval(days => $3))", [o.id, estado, haceDias]);
}
async function entregado() {
  const p = await pedido({ delivery: true });
  const actuar = estado => actuarOperador(base.pool, "aliado-demo", p.reference, { estado, intento: randomUUID(), ...(estado === "entregado" ? { cobroConfirmado: true } : {}) });
  await actuar("aceptado");
  await base.pool.query("UPDATE orders SET status='listo' WHERE reference=$1", [p.reference]);
  await actuar("retirado");
  await actuar("entregado");
  return p;
}
const calificar = (p, datos) => resenas.calificarPedido(base.pool, huella(p.trackingToken), datos);

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
  const { rows: [m] } = await base.pool.query("SELECT merchant_id FROM branches WHERE id='A1'");
  comercioA = m.merchant_id;
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("018 AC-01 · se califica una vez un pedido cerrado, dentro del plazo y sin datos personales", async () => {
  const p = await pedido();
  await assert.rejects(calificar(p, { comida: 5 }), { codigo: "PEDIDO_NO_CERRADO" });
  await cerrar(p);
  for (const comida of [0, 6, 4.5, "5"]) await assert.rejects(calificar(p, { comida }), { codigo: "CALIFICACION_INVALIDA" });
  for (const comentario of ["Llámenme al 966 123 456", "escribe a alguien@correo.pe", "mira https://ejemplo.test"])
    await assert.rejects(calificar(p, { comida: 5, comentario }), { codigo: "DATOS_PERSONALES" });
  await assert.rejects(calificar(p, { comida: 5, reparto: 4 }), { codigo: "CALIFICACION_INVALIDA" }, "Un recojo no tiene reparto.");
  assert.deepEqual(await resenas.resenaDelPedido(base.pool, huella(p.trackingToken)), { puedeResenar: true, conReparto: false });
  assert.equal((await calificar(p, { comida: 5, comentario: "  Pollo   jugoso y caliente " })).guardada, true);
  assert.deepEqual(await resenas.resenaDelPedido(base.pool, huella(p.trackingToken)), { resena: { comida: 5, reparto: null, comentario: "Pollo jugoso y caliente" } });
  await assert.rejects(calificar(p, { comida: 4 }), { codigo: "RESENA_DUPLICADA" });

  const viejo = await pedido();
  await cerrar(viejo, "recogido", 15);
  await assert.rejects(calificar(viejo, { comida: 4 }), { codigo: "RESENA_VENCIDA" });
  assert.equal(await resenas.resenaDelPedido(base.pool, huella(viejo.trackingToken)), null);

  const d = await entregado();
  await calificar(d, { comida: 4, reparto: 5 });
  const { rows: [r] } = await base.pool.query("SELECT carrier_id, delivery_stars FROM order_reviews r JOIN orders o ON o.id=r.order_id WHERE o.reference=$1", [d.reference]);
  assert.deepEqual(r, { carrier_id: "aliado-demo", delivery_stars: 5 });
});

test("018 AC-02 · el comercio ve y responde una vez; cocina y otro comercio no", async () => {
  const p = await pedido();
  await cerrar(p);
  await calificar(p, { comida: 3, comentario: "Llegó tibio" });
  const dueno = personal("dueno", comercioA);
  const lista = (await resenas.resenasComercio(base.pool, dueno)).resenas;
  assert.ok(lista.some(r => r.referencia === p.reference && r.comentario === "Llegó tibio"));
  await assert.rejects(resenas.resenasComercio(base.pool, personal("cocina", comercioA)), { status: 403 });
  assert.equal((await resenas.resenasComercio(base.pool, personal("dueno", "otro-comercio"))).resenas.length, 0);
  await assert.rejects(resenas.responderResena(base.pool, personal("dueno", "otro-comercio"), p.reference, { respuesta: "Gracias" }), { status: 404 });
  assert.deepEqual(await resenas.responderResena(base.pool, dueno, p.reference, { respuesta: "Gracias, mejoraremos el empaque." }), { referencia: p.reference, respondida: true });
  await assert.rejects(resenas.responderResena(base.pool, dueno, p.reference, { respuesta: "Otra vez" }), { codigo: "YA_RESPONDIDA" });
});

test("018 AC-03 · promedio público desde 3 reseñas, sin datos del comprador, y moderación auditada", async () => {
  await base.pool.query("DELETE FROM order_reviews");
  const { rows: [m] } = await base.pool.query("SELECT slug FROM merchants WHERE id=$1", [comercioA]);
  const hechos = [];
  for (const comida of [5, 4]) { const p = await pedido(); await cerrar(p); await calificar(p, { comida, comentario: "Muy rico, volveré" }); hechos.push(p); }
  let pub = await resenas.resenasPublicas(base.pool, m.slug);
  assert.equal(pub.total, 2);
  assert.equal(pub.promedio, null, "Con 2 reseñas no se publica promedio.");
  const p3 = await pedido(); await cerrar(p3); await calificar(p3, { comida: 4 });
  pub = await resenas.resenasPublicas(base.pool, m.slug);
  assert.deepEqual([pub.total, pub.promedio], [3, 4.3]);
  assert.equal(pub.opiniones.length, 2, "Solo las que tienen comentario.");
  const texto = JSON.stringify(pub);
  for (const dato of ["Compra Ficticia", "966000555", hechos[0].reference]) assert.ok(!texto.includes(dato));
  assert.equal(await resenas.resenasPublicas(base.pool, "no-existe"), null);

  const { rows: [o] } = await base.pool.query("SELECT id::text FROM orders WHERE reference=$1", [hechos[0].reference]);
  await assert.rejects(resenas.moderarResena(ADMIN, o.id, { oculta: true }), { status: 400 });
  assert.deepEqual(await resenas.moderarResena(ADMIN, o.id, { oculta: true, motivo: "Contenido ofensivo" }), { id: o.id, oculta: true });
  pub = await resenas.resenasPublicas(base.pool, m.slug);
  assert.deepEqual([pub.total, pub.promedio, pub.opiniones.length], [2, null, 1]);
  const { rows: auditoria } = await base.pool.query("SELECT accion, motivo FROM admin_audit WHERE entidad='resena' AND entidad_id=$1", [o.id]);
  assert.deepEqual(auditoria, [{ accion: "resena_ocultar", motivo: "Contenido ofensivo" }]);
  await resenas.moderarResena(ADMIN, o.id, { oculta: false, motivo: "Revisada de nuevo" });
  assert.equal((await resenas.resenasPublicas(base.pool, m.slug)).total, 3);

  const d = await entregado();
  await calificar(d, { comida: 5, reparto: 4 });
  const admin = await resenas.resenasAdmin(base.pool);
  assert.deepEqual(admin.aliados, [{ aliado: "aliado-demo", total: 1, promedio: 4 }]);
  assert.ok(admin.resenas.some(r => r.id === o.id && r.oculta === false));
});
