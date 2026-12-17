process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
// 027 · Envíos punto a punto: tarifa por distancia (provisional), solicitud, portal del aliado, seguimiento y liquidación.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { recorridoM } from "../../src/lib/geo.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const admin = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
const envios = await import("../../src/envios/envios.ts");
const publico = await import("../../src/app/api/v1/envios/route.ts");
const cotizacion = await import("../../src/app/api/v1/envios/cotizacion/route.ts");
const seguimiento = await import("../../src/app/api/v1/envios/seguimiento/[token]/route.ts");
resolver.deregister();

let base, cookieAdmin;
const ORIGEN = { lat: -13.1601, lng: -74.2251 };   // Centro (ficticio)
const CERCA = { lat: -13.1620, lng: -74.2240 };    // ~300 m
const LEJOS = { lat: -13.1750, lng: -74.2100 };    // ~3 km de recorrido
const MUY_LEJOS = { lat: -13.2500, lng: -74.3000 };

async function llamarAdmin(ruta, method = "GET", datos) {
  const headers = new Headers({ "x-forwarded-for": "10.27.1.1" });
  if (cookieAdmin) headers.set("cookie", cookieAdmin);
  if (datos !== undefined) headers.set("content-type", "application/json");
  const r = await admin[method](new NextRequest("http://localhost/api/v1/admin/" + ruta, { method, headers, body: datos === undefined ? undefined : JSON.stringify(datos) }),
    { params: Promise.resolve({ ruta: ruta.split("/").map(decodeURIComponent) }) });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie") };
}
const pedido = (mas = {}) => ({ intento: randomUUID(), remitente: "Remitente Ficticio", contactoRemitente: "966000111", direccionOrigen: "Jr. Ficticio 100",
  origen: ORIGEN, destinatario: "Destinatario Ficticio", contactoDestinatario: "966000222", direccionDestino: "Av. Ensayo 200", destino: LEJOS,
  descripcion: "Llaves y un libro", tamano: "mediano", medioPago: "efectivo", declaraPermitido: true, ...mas });
const solicitar = async datos => {
  const r = await publico.POST(new NextRequest("http://localhost/api/v1/envios", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.27.1.2" }, body: JSON.stringify(datos) }));
  return { status: r.status, body: await r.json() };
};
const seguir = async token => (await seguimiento.GET(new Request("http://localhost"), { params: Promise.resolve({ token }) })).json();
const actuar = (ref, estado, motivo) => envios.actuarEnvio(base.pool, "aliado-demo", ref, { estado, intento: randomUUID(), ...(motivo ? { motivo } : {}) });

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  const login = await llamarAdmin("sesion", "POST", { login: "admin.ayp", password: "AdminLocal-003!" });
  cookieAdmin = login.cookie.split(";")[0];
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("027 AC-08 · precio por distancia con tarifas provisionales, mínimo, tamaño y alcance", async () => {
  const c = await (await publico.GET()).json();
  assert.equal(c.provisional, true);
  assert.equal(c.activa, true);
  assert.ok(c.prohibidos.length >= 5);
  assert.deepEqual(c.tamanos.map(t => t.clave), ["pequeno", "mediano", "grande"]);
  const cotizar = async cuerpo => {
    const r = await cotizacion.POST(new NextRequest("http://localhost/api/v1/envios/cotizacion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }));
    return { status: r.status, body: await r.json() };
  };
  const cerca = await cotizar({ origen: ORIGEN, destino: CERCA, tamano: "pequeno" });
  assert.equal(cerca.status, 200, JSON.stringify(cerca.body));
  assert.deepEqual([cerca.body.kmAdicionales, cerca.body.totalCentimos, cerca.body.provisional], [0, 600, true]);
  assert.equal(cerca.body.aliadoCentimos, undefined, "La parte del aliado no se publica.");
  const lejos = await cotizar({ origen: ORIGEN, destino: LEJOS, tamano: "grande" });
  const km = Math.ceil((recorridoM(ORIGEN, LEJOS) - 2000) / 1000);
  assert.equal(lejos.body.totalCentimos, 600 + km * 150 + 500);
  assert.equal((await cotizar({ origen: ORIGEN, destino: MUY_LEJOS, tamano: "pequeno" })).body.code, "FUERA_DE_ALCANCE");
  assert.equal((await cotizar({ origen: ORIGEN, destino: ORIGEN, tamano: "pequeno" })).body.code, "MUY_CERCA");
  assert.equal((await cotizar({ origen: ORIGEN, tamano: "pequeno" })).body.code, "UBICACION_REQUERIDA");
  assert.equal((await cotizar({ origen: ORIGEN, destino: LEJOS, tamano: "enorme" })).status, 400);
  assert.equal(envios.precioEnvio({ baseCentimos: 100, incluidosM: 0, porKmCentimos: 0, minimoCentimos: 500, medianoCentimos: 0, grandeCentimos: 0, aliadoBps: 8000, provisional: true }, 50, "pequeno").totalCentimos, 500, "Se aplica el mínimo.");
});

test("027 AC-09 · solicitud con declaración de prohibidos, idempotencia y seguimiento público", async () => {
  assert.equal((await solicitar(pedido({ declaraPermitido: false }))).body.code, "DECLARACION_REQUERIDA");
  assert.equal((await solicitar(pedido({ descripcion: "Dinero para mi tía" }))).body.code, "ARTICULO_PROHIBIDO");
  assert.equal((await solicitar(pedido({ contactoRemitente: "abc" }))).status, 400);
  assert.equal((await solicitar(pedido({ medioPago: "tarjeta" }))).status, 400);
  assert.equal((await solicitar(pedido({ totalCentimos: 1 }))).body.code, "TARIFA_CAMBIO");
  assert.equal((await solicitar(pedido({ pagaConCentimos: 100 }))).body.code, "PAGO_INSUFICIENTE");
  const datos = pedido({ pagaConCentimos: 5000 });
  const ok = await solicitar(datos);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.match(ok.body.referencia, /^QF-E[A-F0-9]{10}$/);
  assert.equal(ok.body.provisional, true);
  assert.equal((await solicitar(datos)).body.code, "INTENTO_USADO");
  const s = await seguir(ok.body.seguimiento);
  assert.equal(s.estado, "solicitado");
  assert.equal(s.totalCentimos, ok.body.totalCentimos);
  assert.equal(s.contactoRemitente, undefined, "El seguimiento no expone teléfonos.");
  assert.equal((await seguir("0".repeat(64))).code, "ENVIO_DESCONOCIDO");
  // Cancelación por el remitente antes de que el aliado acepte.
  const otro = await solicitar(pedido());
  const c = await seguimiento.DELETE(new Request("http://localhost", { method: "DELETE" }), { params: Promise.resolve({ token: otro.body.seguimiento }) });
  assert.equal((await c.json()).estado, "cancelado");
  assert.equal((await seguir(otro.body.seguimiento)).estado, "cancelado");
});

test("027 AC-10 · el aliado acepta, recoge con ubicación en vivo y entrega; la liquidación lleva su parte y la caja el resto", async () => {
  const ok = await solicitar(pedido({ medioPago: "yape" }));
  const ref = ok.body.referencia;
  const lista = (await envios.enviosOperador(base.pool, "aliado-demo")).envios;
  const visto = lista.find(e => e.referencia === ref);
  assert.equal(visto.contactoRemitente, null, "Antes de aceptar, el aliado no ve los teléfonos.");
  await assert.rejects(actuar(ref, "recogido"), { code: "ESTADO_INVALIDO" });
  await assert.rejects(envios.actuarEnvio(base.pool, "otro", ref, { estado: "aceptado", intento: randomUUID() }), { code: "ENVIO_DESCONOCIDO" });
  const intento = randomUUID();
  await envios.actuarEnvio(base.pool, "aliado-demo", ref, { estado: "aceptado", intento });
  assert.deepEqual(await envios.actuarEnvio(base.pool, "aliado-demo", ref, { estado: "aceptado", intento }), { referencia: ref, estado: "aceptado" }, "Reintento idempotente.");
  assert.equal((await envios.enviosOperador(base.pool, "aliado-demo")).envios.find(e => e.referencia === ref).contactoRemitente, "966000111");
  await actuar(ref, "recogido");
  assert.deepEqual(await envios.posicionEnvio(base.pool, "aliado-demo", ref, { lat: -13.165, lng: -74.22 }), { guardada: true });
  assert.deepEqual(await envios.posicionEnvio(base.pool, "aliado-demo", ref, { lat: -13.166, lng: -74.22 }), { guardada: false }, "Máximo un punto cada 5 s.");
  await assert.rejects(envios.posicionEnvio(base.pool, "aliado-demo", ref, { lat: 10, lng: 10 }), { code: "UBICACION_IMPROBABLE" });
  const enCamino = await seguir(ok.body.seguimiento);
  assert.equal(enCamino.estado, "recogido");
  assert.deepEqual(enCamino.enVivo.repartidor, { lat: -13.165, lng: -74.22 });
  assert.ok(enCamino.enVivo.faltanM > 0);
  await actuar(ref, "entregado");
  assert.equal((await seguir(ok.body.seguimiento)).enVivo, null);

  // Un envío rechazado no entra a la liquidación.
  const rechazado = await solicitar(pedido());
  await actuar(rechazado.body.referencia, "rechazado", "Fuera de mi turno");
  await assert.rejects(actuar(rechazado.body.referencia, "aceptado"), { code: "ESTADO_INVALIDO" });

  const panel = (await llamarAdmin("envios")).body;
  assert.equal(panel.tarifa.provisional, true);
  const fila = panel.porLiquidar.find(p => p.aliado === "aliado-demo");
  const { rows: [e] } = await base.pool.query("SELECT fee_cents, carrier_cents FROM parcels WHERE reference=$1", [ref]);
  assert.equal(e.carrier_cents, Math.round(e.fee_cents * 0.8));
  assert.deepEqual([fila.envios, fila.cobradoCentimos, fila.aliadoCentimos], [1, e.fee_cents, e.carrier_cents]);
  const liq = await llamarAdmin("envios/liquidar/aliado-demo", "POST");
  assert.equal(liq.status, 200, JSON.stringify(liq.body));
  assert.equal(liq.body.plataformaCentimos, e.fee_cents - e.carrier_cents);
  assert.equal((await llamarAdmin("envios/liquidar/aliado-demo", "POST")).status, 409, "No se liquida dos veces.");
  const { rows: caja } = await base.pool.query("SELECT comercio, concepto, centimos FROM caja_plataforma WHERE referencia=$1", ["envio:" + ref]);
  assert.deepEqual(caja, [{ comercio: null, concepto: "envio_paqueteria", centimos: e.fee_cents - e.carrier_cents }]);
  assert.equal((await llamarAdmin("envios")).body.ingresosCentimos, e.fee_cents - e.carrier_cents);
});

test("027 AC-11 · /admin cambia las tarifas provisionales con auditoría y puede pausar Envíos", async () => {
  const tarifa = { aliado: "aliado-demo", activa: true, provisional: true, baseCentimos: 700, incluidosM: 1500, porKmCentimos: 200, minimoCentimos: 700,
    maxM: 6000, medianoCentimos: 300, grandeCentimos: 600, aliadoBps: 7500 };
  assert.equal((await llamarAdmin("envios/tarifa", "PUT", { ...tarifa, baseCentimos: -1 })).status, 400);
  assert.equal((await llamarAdmin("envios/tarifa", "PUT", { ...tarifa, aliado: "nadie" })).status, 404);
  assert.equal((await llamarAdmin("envios/tarifa", "PUT", { ...tarifa, extra: 1 })).status, 400);
  const r = await llamarAdmin("envios/tarifa", "PUT", tarifa);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const c = await envios.cotizarEnvio(base.pool, { origen: ORIGEN, destino: CERCA, tamano: "mediano" });
  assert.equal(c.totalCentimos, 1000);
  assert.equal((await llamarAdmin("envios/tarifa", "PUT", { ...tarifa, activa: false })).status, 200);
  await assert.rejects(envios.cotizarEnvio(base.pool, { origen: ORIGEN, destino: CERCA, tamano: "mediano" }), { code: "ENVIOS_PAUSADOS" });
  assert.equal((await solicitar(pedido())).body.code, "ENVIOS_PAUSADOS");
  const { rows } = await base.pool.query("SELECT accion, actor FROM admin_audit WHERE entidad IN ('tarifa_envios','envio') ORDER BY id");
  assert.deepEqual(rows.map(r => r.accion), ["envios_liquidados", "tarifa_envios", "tarifa_envios"]);
});
