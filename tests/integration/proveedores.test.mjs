import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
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
const comprobantes = await import("../../src/proveedores/comprobantes.ts");
const pasarela = await import("../../src/proveedores/pasarela.ts");
const proveedores = await import("../../src/proveedores/proveedores.ts");
const push = await import("../../src/proveedores/push.ts");
const rutaAviso = await import("../../src/app/api/v1/pagos/notificacion/route.ts");
resolver.deregister();

let base, comercioA, comercioB;
const admin = { id: "ensayo", login: "admin.ensayo" };
const personal = (rol, comercio = comercioA, sede = "A1") => ({ login: rol + ".x", rol, sede, comercio, slug: "x" });
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
const mesAnterior = (() => { const [a, m] = hoy.split("-").map(Number); return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7); })();
const pago = (importeCentimos, referencia) => ({ importeCentimos, medio: "yape", referencia, fecha: hoy });
const comprobante = async idPago => (await base.pool.query(
  "SELECT kind, series || '-' || lpad(number::text, 8, '0') AS numero, state, provider_code, refers_to FROM invoices WHERE payment_id=$1 ORDER BY created_at", [idPago])).rows;
const falla = { nombre: "falla", async enviar() { throw new Error("Servicio del operador caído (simulado)."); } };
const aviso = async (cuerpo, firma) => rutaAviso.POST(new NextRequest("http://127.0.0.1/api/v1/pagos/notificacion",
  { method: "POST", body: cuerpo, headers: { "content-type": "application/json", ...(firma ? { "x-ayp-firma": firma } : {}) } }));

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  process.env.QATU_PASARELA_SECRETO = "s".repeat(40);
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ({ rows: [{ merchant_id: comercioA }] } = await base.pool.query("SELECT merchant_id FROM branches WHERE id='A1'"));
  ({ rows: [{ merchant_id: comercioB }] } = await base.pool.query("SELECT merchant_id FROM branches WHERE id='B1'"));
  await base.pool.query("UPDATE merchants SET created_at='2026-01-01', plan='Negocio'");
  await base.pool.query("UPDATE merchants SET ruc=NULL WHERE id=$1", [comercioB]);
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("024 AC-01 · el proveedor se elige por entorno y solo existe el simulado", async () => {
  assert.equal(proveedores.nombreProveedor("comprobantes"), "simulado");
  assert.equal(proveedores.nombreProveedor("pagos"), "simulado");
  assert.equal(proveedores.nombreProveedor("push"), "simulado");
  const { estado } = await mensualidad.emitirEstado(admin, { comercio: comercioA, periodo: mesAnterior });
  process.env.QATU_PROVEEDOR_COMPROBANTES = "sunat-real";
  try {
    assert.throws(() => proveedores.nombreProveedor("comprobantes"), { codigo: "PROVEEDOR_NO_CONFIGURADO" });
    await assert.rejects(mensualidad.registrarPago(admin, estado.id, pago(1000, "OP-REAL")), { codigo: "PROVEEDOR_NO_CONFIGURADO" });
    assert.equal((await base.pool.query("SELECT count(*)::int AS n FROM statement_payments")).rows[0].n, 0);
  } finally { delete process.env.QATU_PROVEEDOR_COMPROBANTES; }
});

test("024 AC-02 · comprobantes con correlativo, falla del proveedor, reintento y nota de crédito", async () => {
  const { rows: [{ id: estadoA }] } = await base.pool.query("SELECT id FROM statements WHERE merchant_id=$1", [comercioA]);
  const primero = await mensualidad.registrarPago(admin, estadoA, pago(1000, "OP-0001"));
  const segundo = await mensualidad.registrarPago(admin, estadoA, pago(1000, "OP-0002"));
  const [p1, p2] = segundo.pagos;
  assert.equal(primero.pagos[0].comprobante.numero, "F001-00000001");
  assert.deepEqual((await comprobante(p1.id)).map(c => [c.kind, c.numero, c.state, c.provider_code]), [["factura", "F001-00000001", "aceptado", "SIM-0"]]);
  assert.deepEqual((await comprobante(p2.id)).map(c => [c.numero, c.state]), [["F001-00000002", "aceptado"]]);
  assert.deepEqual([p2.comprobante.estado, p2.comprobante.simulado], ["aceptado", true]);

  // Comercio sin RUC: boleta. Con el proveedor caído, queda pendiente y se reintenta con el mismo número.
  const { estado: estadoB } = await mensualidad.emitirEstado(admin, { comercio: comercioB, periodo: mesAnterior });
  const db = await base.pool.connect();
  let pendiente;
  try {
    await db.query("BEGIN");
    const idPago = randomUUID();
    await db.query("INSERT INTO statement_payments(id,statement_id,amount_cents,method,reference,paid_on,created_by) VALUES($1,$2,500,'efectivo','EF-1',$3,'admin.ensayo')", [idPago, estadoB.id, hoy]);
    pendiente = await comprobantes.crearComprobantePago(db, idPago, comercioB, 500);
    await db.query("COMMIT");
  } catch (error) { await db.query("ROLLBACK"); throw error; } finally { db.release(); }
  assert.deepEqual(await comprobantes.enviarPendientes([pendiente], falla), [{ id: pendiente, estado: "pendiente", error: "Servicio del operador caído (simulado)." }]);
  const { rows: [b] } = await base.pool.query("SELECT series || '-' || lpad(number::text, 8, '0') AS numero, state, attempts FROM invoices WHERE id=$1", [pendiente]);
  assert.deepEqual([b.numero, b.state, b.attempts], ["B001-00000001", "pendiente", 1]);
  await assert.rejects(comprobantes.reintentarComprobante(admin, pendiente, falla), { codigo: "COMPROBANTE_PENDIENTE" });
  assert.equal((await comprobantes.reintentarComprobante(admin, pendiente)).estado, "aceptado");
  const { rows: [b2] } = await base.pool.query("SELECT series || '-' || lpad(number::text, 8, '0') AS numero, state, attempts FROM invoices WHERE id=$1", [pendiente]);
  assert.deepEqual([b2.numero, b2.state, b2.attempts], ["B001-00000001", "aceptado", 3]);

  // Anular el segundo pago emite FC01-00000001, que remite a F001-00000002.
  const anulado = await mensualidad.anularPago(admin, p2.id, { motivo: "Pago duplicado de ensayo" });
  const conNota = anulado.pagos.find(p => p.id === p2.id);
  assert.deepEqual([conNota.notaCredito.numero, conNota.notaCredito.remiteA, conNota.notaCredito.estado], ["FC01-00000001", "F001-00000002", "aceptado"]);
  // El dueño ve sus comprobantes con la marca de simulado; nunca los de otro comercio.
  const plan = await mensualidad.planComercio(personal("dueno"));
  const vistos = plan.estados.flatMap(e => e.pagos.map(p => p.comprobante?.numero));
  assert.deepEqual(vistos, ["F001-00000001"]);
  assert.equal(plan.estados[0].pagos[0].comprobante.simulado, true);
  const { rows: auditoria } = await base.pool.query("SELECT accion FROM admin_audit WHERE entidad='comprobante'");
  assert.deepEqual(auditoria.map(a => a.accion), ["reintentar_comprobante", "reintentar_comprobante"]);
});

test("024 AC-03 · pasarela simulada: intención, firma, idempotencia, rechazo, vencimiento y conflicto", async () => {
  const { rows: [{ id: estado }] } = await base.pool.query("SELECT id FROM statements WHERE merchant_id=$1", [comercioA]);
  // Una compilación de producción sin QATU_PASARELA_SIMULADA=1 no ofrece la pasarela simulada ni acepta sus avisos.
  const entorno = process.env.NODE_ENV;
  process.env.NODE_ENV = "production"; delete process.env.QATU_PASARELA_SIMULADA;
  try {
    await assert.rejects(pasarela.crearIntencion(personal("dueno"), { estado }), { codigo: "PASARELA_NO_DISPONIBLE" });
    const falso = JSON.stringify({ intencion: randomUUID(), estado: "aprobado", importeCentimos: 1, operacion: "SIM-X1" });
    assert.equal((await aviso(falso, proveedores.firmar(falso))).status, 503);
    assert.equal(proveedores.pasarelaSimuladaPermitida(), false);
    process.env.QATU_PASARELA_SIMULADA = "1";
    assert.equal(proveedores.pasarelaSimuladaPermitida(), true);
  } finally { process.env.NODE_ENV = entorno; }
  await assert.rejects(pasarela.crearIntencion(personal("encargado"), { estado }), { status: 403 });
  await assert.rejects(pasarela.crearIntencion(personal("dueno", comercioB, "B1"), { estado }), { status: 404 });
  const saldoAntes = (await mensualidad.planComercio(personal("dueno"))).estados[0].saldoCentimos;
  const { intencion, importeCentimos, url } = await pasarela.crearIntencion(personal("dueno"), { estado });
  assert.equal(importeCentimos, saldoAntes);
  assert.equal(url, "/pasarela-simulada/" + intencion);

  const cuerpo = JSON.stringify({ intencion, estado: "aprobado", importeCentimos, operacion: "SIM-ABC123" });
  assert.equal((await aviso(cuerpo, proveedores.firmar(cuerpo).replace(/^./, c => c === "a" ? "b" : "a"))).status, 401);
  assert.equal((await aviso(cuerpo)).status, 401);
  const r1 = await aviso(cuerpo, proveedores.firmar(cuerpo));
  assert.equal(r1.status, 200);
  const aprobado = await r1.json();
  assert.equal(aprobado.estado, "aprobada");
  const r2 = await (await aviso(cuerpo, proveedores.firmar(cuerpo))).json();
  assert.deepEqual([r2.estado, r2.pago, r2.repetido], ["aprobada", aprobado.pago, true]);
  const { rows: pagos } = await base.pool.query("SELECT method, reference, created_by FROM statement_payments WHERE id=$1", [aprobado.pago]);
  assert.deepEqual(pagos.map(p => [p.method, p.reference, p.created_by]), [["pasarela", "SIM-ABC123", "pasarela"]]);
  assert.deepEqual((await comprobante(aprobado.pago)).map(c => [c.numero, c.state]), [["F001-00000003", "aceptado"]]);
  const plan = await mensualidad.planComercio(personal("dueno"));
  assert.equal(plan.estados[0].situacion, "pagado");
  await assert.rejects(pasarela.crearIntencion(personal("dueno"), { estado }), { codigo: "SIN_SALDO" });

  // Rechazo, vencimiento y conflicto sobre el estado del comercio B.
  const { rows: [{ id: estadoB }] } = await base.pool.query("SELECT id FROM statements WHERE merchant_id=$1", [comercioB]);
  const dueB = personal("dueno", comercioB, "B1");
  const rechazo = await pasarela.crearIntencion(dueB, { estado: estadoB });
  assert.equal((await pasarela.decidirSimulado(rechazo.intencion, "rechazar")).estado, "rechazada");
  assert.equal((await base.pool.query("SELECT count(*)::int AS n FROM statement_payments WHERE statement_id=$1", [estadoB])).rows[0].n, 1);
  const vencida = await pasarela.crearIntencion(dueB, { estado: estadoB });
  await base.pool.query("UPDATE payment_intents SET expires_at = now() - interval '1 minute' WHERE id=$1", [vencida.intencion]);
  await assert.rejects(pasarela.decidirSimulado(vencida.intencion, "aprobar"), { codigo: "INTENCION_VENCIDA" });
  assert.equal((await base.pool.query("SELECT state FROM payment_intents WHERE id=$1", [vencida.intencion])).rows[0].state, "vencida");
  const tarde = await pasarela.crearIntencion(dueB, { estado: estadoB });
  await mensualidad.registrarPago(admin, estadoB, pago(100, "OP-CAJA"));
  assert.equal((await pasarela.decidirSimulado(tarde.intencion, "aprobar")).estado, "conflicto");
  const { intenciones } = await pasarela.intencionesAdmin();
  assert.equal(intenciones[0].estado, "conflicto");
  const { rows: [conflicto] } = await base.pool.query("SELECT accion FROM admin_audit WHERE entidad='intencion_pago'");
  assert.equal(conflicto.accion, "pago_en_conflicto");
});

test("024 AC-04 · push simulado por dispositivo, sin datos personales", async () => {
  const { rows: [t] } = await base.pool.query("SELECT market_entry_token AS token FROM branches WHERE id='A1'");
  const { cartToken } = await openCart(base.pool, { branchId: "A1", entryToken: t.token });
  const rev = await reviewCart(base.pool, { cartToken, items: [{ productId: "A-P01", quantity: 1 }] });
  const pedido = await confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000777" });
  const { rows: [o] } = await base.pool.query("SELECT id, tracking_hash FROM orders WHERE reference=$1", [pedido.reference]);
  // Sin dispositivos, ningún mensaje.
  await base.pool.query("UPDATE orders SET status='confirmado' WHERE id=$1", [o.id]);
  assert.equal((await push.bandejaPush(base.pool)).length, 0);
  await assert.rejects(push.registrarDispositivo(base.pool, o.tracking_hash, { dispositivo: "corto" }), { status: 400 });
  await assert.rejects(push.registrarDispositivo(base.pool, "no-existe", { dispositivo: "sim-" + "a".repeat(30) }), { status: 404 });
  for (const n of [1, 2, 3]) await push.registrarDispositivo(base.pool, o.tracking_hash, { dispositivo: `sim-dispositivo-${n}-0123456789` });
  await push.registrarDispositivo(base.pool, o.tracking_hash, { dispositivo: "sim-dispositivo-1-0123456789" }); // repetido: sin cambio
  await assert.rejects(push.registrarDispositivo(base.pool, o.tracking_hash, { dispositivo: "sim-dispositivo-4-0123456789" }), { codigo: "DEMASIADOS_DISPOSITIVOS" });
  await base.pool.query("UPDATE orders SET status='en preparación' WHERE id=$1", [o.id]);
  await base.pool.query("UPDATE orders SET status='listo' WHERE id=$1", [o.id]);
  const bandeja = await push.bandejaPush(base.pool);
  assert.equal(bandeja.length, 6);
  assert.deepEqual([...new Set(bandeja.map(m => m.cuerpo))].sort(), ["Tu pedido está listo.", "Tu pedido se está preparando."]);
  assert.ok(bandeja.every(m => m.titulo === "Pedido " + pedido.reference && !/Ficticia|966000777|S\//.test(m.titulo + m.cuerpo)));
  assert.ok(bandeja.every(m => m.dispositivo.includes("…") && !m.dispositivo.includes("0123456789")));
});
