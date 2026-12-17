import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, reviewCart } from "../../src/compra-servidor/compras.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const mensualidad = await import("../../src/planes/mensualidad.ts");
const administracion = await import("../../src/admin/administracion.ts");
const turno = await import("../../src/gestion/turno.ts");
const { configurar } = await import("../../src/gestion/carta.ts");
resolver.deregister();

let base, comercioA, comercioB;
const admin = { id: "ensayo", login: "admin.ensayo" };
const personal = (rol, comercio = comercioA, sede = "A1") => ({ login: rol + ".x", rol, sede, comercio, slug: "x" });
// Meses en hora de Lima: el anterior (cerrado), el previo a ese y el actual (abierto).
const mesLima = (desplazamiento) => {
  const [a, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date()).split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + desplazamiento, 1));
  return d.toISOString().slice(0, 7);
};
const anterior = mesLima(-1), antepasado = mesLima(-2), actual = mesLima(0);

/** Pedido cerrado (recogido) con fecha de cierre a mitad del mes indicado. */
async function pedidoCerrado({ canal, branch = "A1", producto = "A-P01", mes = anterior }) {
  const columna = canal === "directo" ? "direct_entry_token" : "market_entry_token";
  const { rows: [t] } = await base.pool.query(`SELECT ${columna} AS token FROM branches WHERE id=$1`, [branch]);
  const { cartToken } = await openCart(base.pool, { branchId: branch, entryToken: t.token });
  const rev = await reviewCart(base.pool, { cartToken, items: [{ productId: producto, quantity: 1 }] });
  const pedido = await confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000777" });
  const { rows: [o] } = await base.pool.query("SELECT o.id, b.merchant_id FROM orders o JOIN branches b ON b.id=o.branch_id WHERE reference=$1", [pedido.reference]);
  for (const estado of ["confirmado", "en preparación", "listo"]) await base.pool.query("UPDATE orders SET status=$2 WHERE id=$1", [o.id, estado]);
  await turno.aplicarEstado(personal("dueno", o.merchant_id, branch), pedido.reference, { estado: "recogido", cobroConfirmado: true });
  await base.pool.query("UPDATE order_events SET created_at = ($2 || '-15 12:00')::timestamp AT TIME ZONE 'America/Lima' WHERE order_id=$1", [o.id, mes]);
  return pedido;
}

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ({ rows: [{ merchant_id: comercioA }] } = await base.pool.query("SELECT merchant_id FROM branches WHERE id='A1'"));
  ({ rows: [{ merchant_id: comercioB }] } = await base.pool.query("SELECT merchant_id FROM branches WHERE id='B1'"));
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("022 AC-01 · tarifario, acompañamiento y activación", async () => {
  const { planes } = await administracion.listarComercios();
  assert.deepEqual(planes.map(p => [p.plan, p.cuotaCentimos, p.tasaPuntos]),
    [["Libre", 0, 1000], ["Básico", 4900, 600], ["Negocio", 9900, 400], ["Profesional", 14900, 200]]);
  await mensualidad.cambiarAcompanamiento(admin, comercioA, { activo: true });
  await assert.rejects(mensualidad.cambiarAcompanamiento(admin, comercioA, { activo: "sí" }), { status: 400 });
  await assert.rejects(mensualidad.cambiarAcompanamiento(admin, "no-existe", { activo: true }), { status: 404 });
  assert.equal((await mensualidad.registrarActivacion(admin, comercioA)).importeCentimos, 14900);
  await assert.rejects(mensualidad.registrarActivacion(admin, comercioA), { codigo: "ACTIVACION_YA_REGISTRADA" });
  const { rows } = await base.pool.query("SELECT accion FROM admin_audit WHERE comercio_id=$1 ORDER BY id", [comercioA]);
  assert.deepEqual(rows.map(r => r.accion), ["activar_acompanamiento", "registrar_activacion"]);
});

test("022 AC-02 · estado de cuenta de un mes cerrado", async () => {
  await pedidoCerrado({ canal: "vitrina" });           // S/ 40 en vitrina al 4 %: S/ 1.60
  await pedidoCerrado({ canal: "directo" });           // web propia: sin comisión
  await pedidoCerrado({ canal: "vitrina", mes: actual }); // otro mes: no entra
  const { nuevo, estado } = await mensualidad.emitirEstado(admin, { comercio: comercioA, periodo: anterior });
  assert.equal(nuevo, true);
  assert.deepEqual([estado.plan, estado.cuotaCentimos, estado.acompanamientoCentimos, estado.comisionCentimos, estado.pedidosVitrina,
    estado.cargosCentimos, estado.totalCentimos, estado.situacion], ["Negocio", 9900, 10000, 160, 1, 14900, 34960, "pendiente"]);
  const otra = await mensualidad.emitirEstado(admin, { comercio: comercioA, periodo: anterior });
  assert.deepEqual([otra.nuevo, otra.estado.id, otra.estado.totalCentimos], [false, estado.id, 34960]);
  await assert.rejects(mensualidad.emitirEstado(admin, { comercio: comercioA, periodo: actual }), { codigo: "MES_ABIERTO" });
  await assert.rejects(mensualidad.emitirEstado(admin, { comercio: comercioA, periodo: "2026-13" }), { codigo: "PERIODO_INVALIDO" });
  await assert.rejects(mensualidad.emitirEstado(admin, { comercio: "no-existe", periodo: anterior }), { status: 404 });
  // La activación se factura una sola vez.
  const previo = (await mensualidad.emitirEstado(admin, { comercio: comercioA, periodo: antepasado })).estado;
  assert.deepEqual([previo.cargosCentimos, previo.comisionCentimos, previo.totalCentimos], [0, 0, 19900]);
});

test("022 AC-02 · un cambio de plan antes de emitir no rebaja la cuota", async () => {
  await administracion.cambiarComercio(admin, comercioB, { plan: "Profesional" });
  await administracion.cambiarComercio(admin, comercioB, { plan: "Libre" });
  await base.pool.query("UPDATE plan_changes SET changed_at = ($2 || '-20 12:00')::timestamp AT TIME ZONE 'America/Lima' WHERE merchant_id=$1", [comercioB, anterior]);
  const { estado } = await mensualidad.emitirEstado(admin, { comercio: comercioB, periodo: anterior });
  assert.deepEqual([estado.plan, estado.cuotaCentimos], ["Profesional", 14900]);
  // Un mes sin cambios usa el plan que regía al empezarlo.
  const { estado: previo } = await mensualidad.emitirEstado(admin, { comercio: comercioB, periodo: antepasado });
  assert.deepEqual([previo.plan, previo.cuotaCentimos], ["Negocio", 9900]);
  // El cambio del dueño también queda en el historial.
  await configurar(personal("dueno", comercioB, "B1"), { plan: "Básico" });
  const { rows } = await base.pool.query("SELECT plan_before, plan_after, changed_by FROM plan_changes WHERE merchant_id=$1 ORDER BY id DESC LIMIT 1", [comercioB]);
  assert.deepEqual([rows[0].plan_before, rows[0].plan_after, rows[0].changed_by], ["Libre", "Básico", "dueno:dueno.x"]);
});

test("022 AC-03 · pagos parciales, exceso y anulación", async () => {
  const { estados: [estado] } = await mensualidad.estadosAdmin(new URLSearchParams({ comercio: comercioA, periodo: anterior }));
  const pago = { medio: "yape", referencia: "OP-0001", fecha: anterior + "-28" };
  const parcial = await mensualidad.registrarPago(admin, estado.id, { ...pago, importeCentimos: 20000 });
  assert.deepEqual([parcial.situacion, parcial.saldoCentimos], ["parcial", 14960]);
  await assert.rejects(mensualidad.registrarPago(admin, estado.id, { ...pago, importeCentimos: 50000 }), { codigo: "PAGO_EXCEDE_SALDO" });
  await assert.rejects(mensualidad.registrarPago(admin, estado.id, { ...pago, importeCentimos: 100, fecha: "2099-01-01" }), { codigo: "FECHA_INVALIDA" });
  await assert.rejects(mensualidad.registrarPago(admin, estado.id, { ...pago, importeCentimos: 100, medio: "bitcoin" }), { status: 400 });
  await assert.rejects(mensualidad.registrarPago(admin, estado.id, { ...pago, importeCentimos: 1.5 }), { codigo: "IMPORTE_INVALIDO" });
  await assert.rejects(mensualidad.registrarPago(admin, randomUUID(), { ...pago, importeCentimos: 100 }), { status: 404 });
  const pagado = await mensualidad.registrarPago(admin, estado.id, { ...pago, medio: "efectivo", referencia: "Caja", importeCentimos: 14960 });
  assert.deepEqual([pagado.situacion, pagado.saldoCentimos], ["pagado", 0]);
  await assert.rejects(mensualidad.anularPago(admin, pagado.pagos[0].id, { motivo: "no" }), { status: 400 });
  const reabierto = await mensualidad.anularPago(admin, pagado.pagos[0].id, { motivo: "Operación duplicada en el registro" });
  assert.deepEqual([reabierto.situacion, reabierto.saldoCentimos, reabierto.pagos[0].anulado], ["parcial", 20000, true]);
  await assert.rejects(mensualidad.anularPago(admin, pagado.pagos[0].id, { motivo: "Otra vez por error" }), { codigo: "PAGO_ANULADO" });
  const { rows } = await base.pool.query("SELECT count(*)::int AS n FROM admin_audit WHERE accion IN ('registrar_pago','anular_pago')");
  assert.equal(rows[0].n, 3);
});

test("022 AC-04 · el dueño ve solo su plan y sus estados", async () => {
  await assert.rejects(mensualidad.planComercio(personal("encargado")), { status: 403 });
  await assert.rejects(mensualidad.planComercio(personal("cocina")), { status: 403 });
  const propio = await mensualidad.planComercio(personal("dueno"));
  assert.deepEqual([propio.plan, propio.cuotaCentimos, propio.acompanamiento], ["Negocio", 9900, true]);
  assert.deepEqual(propio.estados.map(e => [e.periodo, e.saldoCentimos]), [[anterior, 20000], [antepasado, 19900]]);
  assert.equal(propio.estados[0].pagos.length, 1, "el pago anulado no se muestra al dueño");
  assert.ok(!("registradoPor" in propio.estados[0].pagos[0]));
  const ajeno = await mensualidad.planComercio(personal("dueno", comercioB, "B1"));
  assert.ok(ajeno.estados.every(e => e.comercio === comercioB));
});

test("022 · no se emite un mes anterior al alta del comercio", async () => {
  await base.pool.query("UPDATE merchants SET created_at = now() WHERE id=$1", [comercioB]);
  await assert.rejects(mensualidad.emitirEstado(admin, { comercio: comercioB, periodo: "2025-06" }), { codigo: "ANTES_DEL_ALTA" });
});
