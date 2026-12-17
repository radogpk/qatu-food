process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
// 029 · Repartidores con cuenta propia y asignación automática: altas, estado y capacidad, ofertas con plazo que pasan al
// siguiente, alerta sin repartidor, asignación manual, concurrencia (dos repartidores nunca toman el mismo viaje) y cuadre.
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
const asignacion = await import("../../src/despacho/asignacion.ts");
const envios = await import("../../src/envios/envios.ts");
const rutaOperador = await import("../../src/app/api/v1/operador/[...ruta]/route.ts");
const admin = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
resolver.deregister();

const ALIADO = "aliado-demo";
const CERCA = { lat: -13.1604, lng: -74.2252 };   // a ~50 m de la sede A1 (ficticio)
const MEDIO = { lat: -13.1700, lng: -74.2200 };   // ~1,2 km
let base, ensayo, cookieAdmin, cookieDespacho;
const riders = {};   // clave → { id, usuario, cookie }

async function llamar(modulo, prefijo, cookie, ruta, method = "GET", datos) {
  const headers = new Headers({ "x-forwarded-for": "10.29.1." + Math.floor(Math.random() * 200) });
  if (cookie) headers.set("cookie", cookie);
  if (datos !== undefined) headers.set("content-type", "application/json");
  const [camino, consulta] = ruta.split("?");
  const r = await modulo[method](new NextRequest("http://localhost/api/v1/" + prefijo + "/" + ruta, { method, headers, body: datos === undefined ? undefined : JSON.stringify(datos) }),
    { params: Promise.resolve({ ruta: camino.split("/") }) });
  void consulta;
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie") };
}
const despacho = (ruta, method, datos) => llamar(rutaOperador, "operador", cookieDespacho, ruta, method, datos);
const comoRider = (clave, ruta, method, datos) => llamar(rutaOperador, "operador", riders[clave].cookie, ruta, method, datos);
const llamarAdmin = (ruta, method, datos) => llamar(admin, "admin", cookieAdmin, ruta, method, datos);
const q = (sql, p) => base.pool.query(sql, p).then(r => r.rows);

async function pedido() {
  const t = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { cartToken } = await openCart(base.pool, { branchId: "A1", entryToken: t.direct_entry_token });
  const rev = await reviewCart(base.pool, { cartToken, items: [{ productId: "A-P02", quantity: 1 }],
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 321" } });
  const r = await confirmOrder(base.pool, { cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000555" });
  const [{ id }] = await q("SELECT id::text FROM orders WHERE reference=$1", [r.reference]);
  return { ref: r.reference, id };
}
const envio = (medioPago = "efectivo") => envios.solicitarEnvio(base.pool, { intento: randomUUID(), remitente: "Remitente Ficticio", contactoRemitente: "966000111",
  direccionOrigen: "Jr. Ficticio 100", origen: { lat: -13.1601, lng: -74.2251 }, destinatario: "Destinatario Ficticio", contactoDestinatario: "966000222",
  direccionDestino: "Av. Ensayo 200", destino: { lat: -13.1750, lng: -74.2100 }, descripcion: "Llaves y un libro", tamano: "pequeno", medioPago, declaraPermitido: true });
const ofertaDe = async ref => (await q(`SELECT f.id::text, f.rider_id AS rider, f.state FROM delivery_offers f
  LEFT JOIN delivery_trips t ON t.order_id=f.order_id LEFT JOIN orders o ON o.id=t.order_id LEFT JOIN parcels p ON p.id=f.parcel_id
  WHERE (o.reference=$1 OR p.reference=$1) AND f.state='pendiente'`, [ref]))[0];
const alta = (datos) => despacho("repartidores", "POST", { vehiculo: "moto", tipoDocumento: "DNI", ...datos });

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
  cookieAdmin = (await llamarAdmin("sesion", "POST", { login: "admin.ayp", password: "AdminLocal-003!" })).cookie.split(";")[0];
  cookieDespacho = (await despacho("sesion", "POST", { login: "operador.local", password: "AliadoLocal-002!" })).cookie.split(";")[0];
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("029 AC-01 · el despachador da de alta repartidores con datos mínimos validados; el documento se muestra enmascarado", async () => {
  assert.equal((await alta({ nombre: "Ana Ficticia", usuario: "ana.reparto", celular: "12345", placa: "ABC-123", documento: "40000001" })).status, 400);
  assert.equal((await alta({ nombre: "Ana Ficticia", usuario: "ana.reparto", celular: "966100001", documento: "40000001" })).status, 400, "moto sin placa");
  assert.equal((await alta({ nombre: "Ana Ficticia", usuario: "operador.local", celular: "966100001", placa: "ABC-123", documento: "40000001" })).status, 409, "usuario del despachador");
  assert.equal((await alta({ nombre: "Ana Ficticia", usuario: "ana.reparto", celular: "966100001", placa: "ABC-123", documento: "40000001", rol: "admin" })).status, 400);
  for (const [clave, datos] of Object.entries({
    ana: { nombre: "Ana Ficticia", usuario: "ana.reparto", celular: "966100001", placa: "ABC-123", documento: "40000001" },
    beto: { nombre: "Beto Ficticio", usuario: "beto.reparto", celular: "966100002", placa: "XYZ-789", documento: "40000002" },
    caro: { nombre: "Caro Ficticia", usuario: "caro.reparto", celular: "966100003", vehiculo: "bicicleta", documento: "40000003" } })) {
    const r = await alta(datos);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.claveTemporal, /^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/);
    riders[clave] = { id: r.body.id, usuario: r.body.usuario, temporal: r.body.claveTemporal };
  }
  assert.equal((await alta({ nombre: "Otra", usuario: "ana.reparto", celular: "966100009", placa: "ABC-999", documento: "40000009" })).status, 409);
  const lista = await despacho("repartidores");
  assert.equal(lista.status, 200);
  assert.equal(lista.body.plazoS, 60);
  const ana = lista.body.repartidores.find(r => r.id === riders.ana.id);
  assert.equal(ana.documento, "•••••001");
  assert.equal(ana.estado, "no disponible");
  assert.equal(ana.capacidad, 1);
  assert.equal(JSON.stringify(lista.body).includes("40000001"), false, "el documento completo no sale del servidor");
});

test("029 AC-02 · el repartidor entra con su cuenta, cambia la clave temporal y no accede a lo del despachador", async () => {
  for (const clave of ["ana", "beto", "caro"]) {
    const login = await llamar(rutaOperador, "operador", null, "sesion", "POST", { login: riders[clave].usuario, password: riders[clave].temporal });
    assert.equal(login.status, 200);
    riders[clave].cookie = login.cookie.split(";")[0];
    const s = await comoRider(clave, "sesion");
    assert.equal(s.body.rol, "repartidor");
    assert.equal(s.body.debeCambiarClave, true);
    assert.equal((await comoRider(clave, "ofertas")).body.code, "CLAVE_TEMPORAL");
    assert.equal((await comoRider(clave, "clave", "POST", { actual: riders[clave].temporal, nueva: "corta" })).status, 400);
    assert.equal((await comoRider(clave, "clave", "POST", { actual: riders[clave].temporal, nueva: "Reparto-Ficticio-29" })).status, 200);
    await base.pool.query("UPDATE delivery_riders SET docs_status='aprobado', training_completed=true, legal_version='v1.0-2026-12' WHERE id=$1", [riders[clave].id]);
  }
  assert.equal((await comoRider("ana", "repartidores")).status, 403);
  assert.equal((await comoRider("ana", "repartidores", "POST", { nombre: "x" })).body.code, "SOLO_DESPACHADOR");
  assert.equal((await despacho("sesion")).body.rol, "despachador");
});

test("029 AC-03 · la oferta va al más cercano; si rechaza o vence pasa al siguiente; si nadie puede, alerta al despacho y al local", async () => {
  // Sin nadie disponible el viaje queda sin repartidor desde el primer momento.
  const solo = await pedido();
  const [sin] = await q("SELECT unassigned_since FROM delivery_trips WHERE order_id=$1", [solo.id]);
  assert.ok(sin.unassigned_since, "alerta: nadie disponible");
  const viajes = await despacho("viajes");
  assert.ok(viajes.body.viajes.find(v => v.referencia === solo.ref).sinRepartidorDesde);

  await comoRider("ana", "turno", "POST", { disponible: true, ...CERCA });
  // Al ponerse disponible recibe lo pendiente.
  assert.equal((await ofertaDe(solo.ref))?.rider, riders.ana.id);
  await comoRider("beto", "turno", "POST", { disponible: true, ...MEDIO });
  await comoRider("caro", "turno", "POST", { disponible: true });

  const ofertas = await comoRider("ana", "ofertas");
  assert.equal(ofertas.body.ofertas.length, 1);
  const o = ofertas.body.ofertas[0];
  assert.equal(o.referencia, solo.ref);
  assert.ok(o.restanS > 0 && o.restanS <= 60);
  assert.equal(o.plazoS, 60);
  assert.equal(JSON.stringify(o).includes("966000555"), false, "la oferta no lleva el contacto del comprador");

  assert.equal((await comoRider("ana", "ofertas/" + o.id, "POST", { decision: "rechazar", motivo: "Llanta baja" })).status, 200);
  assert.equal((await comoRider("ana", "ofertas/" + o.id, "POST", { decision: "rechazar", motivo: "Llanta baja" })).status, 200, "idempotente");
  assert.equal((await comoRider("ana", "ofertas/" + o.id, "POST", { decision: "aceptar" })).status, 409);
  assert.equal((await ofertaDe(solo.ref)).rider, riders.beto.id, "segundo: el más cercano que queda");

  // Vence el plazo de Beto: pasa a Caro (sin ubicación, al final del orden).
  await q("UPDATE delivery_offers SET offered_at=offered_at-interval '2 minutes', expires_at=clock_timestamp()-interval '1 second' WHERE rider_id=$1 AND state='pendiente'", [riders.beto.id]);
  const deBeto = (await q("SELECT id::text FROM delivery_offers WHERE rider_id=$1 ORDER BY id DESC LIMIT 1", [riders.beto.id]))[0];
  assert.equal((await comoRider("beto", "ofertas/" + deBeto.id, "POST", { decision: "aceptar" })).body.code, "OFERTA_VENCIDA");
  assert.equal((await ofertaDe(solo.ref)).rider, riders.caro.id);

  // Caro también la deja vencer: no queda nadie que no la haya visto → sin repartidor.
  await q("UPDATE delivery_offers SET offered_at=offered_at-interval '2 minutes', expires_at=clock_timestamp()-interval '1 second' WHERE rider_id=$1 AND state='pendiente'", [riders.caro.id]);
  const barrido = await asignacion.barrerOfertas(base.pool, ALIADO);
  assert.equal(barrido.vencidas, 1);
  assert.equal(await ofertaDe(solo.ref), undefined);
  const [t] = await q("SELECT state, rider_id, unassigned_since FROM delivery_trips WHERE order_id=$1", [solo.id]);
  assert.equal(t.state, "solicitado");
  assert.ok(t.unassigned_since, "alerta al despachador y al local");
  // El local lo ve en su tablero (gestión).
  const [g] = await q(`SELECT t.unassigned_since IS NOT NULL AS alerta FROM orders o JOIN delivery_trips t ON t.order_id=o.id WHERE o.reference=$1`, [solo.ref]);
  assert.equal(g.alerta, true);

  // Asignación manual del despachador.
  const manual = await despacho("viajes/" + solo.ref + "/asignar", "POST", { repartidor: riders.beto.id });
  assert.equal(manual.status, 200);
  const [m] = await q("SELECT state, rider_id, unassigned_since FROM delivery_trips WHERE order_id=$1", [solo.id]);
  assert.deepEqual([m.state, m.rider_id, m.unassigned_since], ["aceptado", riders.beto.id, null]);
  assert.equal((await despacho("viajes/" + solo.ref + "/asignar", "POST", { repartidor: riders.beto.id })).status, 200, "idempotente");
  const deBetoViajes = await comoRider("beto", "viajes");
  assert.deepEqual(deBetoViajes.body.viajes.map(v => v.referencia), [solo.ref]);
  assert.equal((await comoRider("ana", "viajes")).body.viajes.length, 0, "cada repartidor ve solo lo suyo");
  assert.equal((await comoRider("ana", "viajes/" + solo.ref, "POST", { estado: "incidencia", motivo: "x", intento: randomUUID() })).status, 404);
  // Beto está en viaje y con capacidad 1: no recibe más ofertas.
  const lista = await despacho("repartidores");
  assert.equal(lista.body.repartidores.find(r => r.id === riders.beto.id).estado, "en viaje");
  const otro = await pedido();
  assert.notEqual((await ofertaDe(otro.ref))?.rider, riders.beto.id);
  assert.equal((await despacho("viajes/" + otro.ref + "/asignar", "POST", { repartidor: riders.beto.id })).body.code, "SIN_CUPO_REPARTIDOR");
});

test("029 AC-04 · concurrencia: dos repartidores nunca toman el mismo viaje y nadie tiene dos ofertas a la vez", async () => {
  // Despeja: todos libres, sin ofertas pendientes.
  await q("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp() WHERE state='pendiente'");
  await q("UPDATE delivery_trips SET state='cancelado' WHERE state IN ('solicitado','aceptado')");
  await q("UPDATE parcels SET state='cancelado', closed_at=now() WHERE state IN ('solicitado','aceptado')");
  // Diez envíos y barridos en paralelo.
  const creados = await Promise.all(Array.from({ length: 10 }, () => envio()));
  await Promise.all(Array.from({ length: 8 }, () => asignacion.barrerOfertas(base.pool, ALIADO)));
  const porRider = await q("SELECT rider_id, count(*)::int AS n FROM delivery_offers WHERE state='pendiente' GROUP BY rider_id");
  assert.ok(porRider.every(r => r.n === 1), "una oferta pendiente por repartidor");
  assert.equal(porRider.length, 3);
  const porEnvio = await q("SELECT parcel_id, count(*)::int AS n FROM delivery_offers WHERE state='pendiente' GROUP BY parcel_id");
  assert.ok(porEnvio.every(r => r.n === 1), "una oferta pendiente por envío");

  // Carrera: Ana acepta su oferta mientras el despachador asigna ese mismo envío a Caro.
  const deAna = (await q("SELECT f.id::text, p.reference FROM delivery_offers f JOIN parcels p ON p.id=f.parcel_id WHERE f.rider_id=$1 AND f.state='pendiente'", [riders.ana.id]))[0];
  await q("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp() WHERE rider_id=$1 AND state='pendiente'", [riders.caro.id]);
  const [acepta, asigna] = await Promise.all([
    comoRider("ana", "ofertas/" + deAna.id, "POST", { decision: "aceptar" }),
    despacho("envios/" + deAna.reference + "/asignar", "POST", { repartidor: riders.caro.id })]);
  const [p] = await q("SELECT state, rider_id FROM parcels WHERE reference=$1", [deAna.reference]);
  assert.equal(p.state, "aceptado");
  assert.ok([riders.ana.id, riders.caro.id].includes(p.rider_id));
  // Quien ganó quedó registrado; el otro recibió un rechazo claro o la asignación fue la última palabra del despachador.
  const eventos = await q("SELECT count(*)::int AS n FROM parcel_events e JOIN parcels p ON p.id=e.parcel_id WHERE p.reference=$1 AND e.state='aceptado'", [deAna.reference]);
  assert.ok(eventos[0].n >= 1);
  if (p.rider_id === riders.caro.id) assert.ok(acepta.status === 409 || asigna.status === 200);
  else assert.equal(acepta.status, 200);

  // Carrera pura entre repartidores: dos ofertas forzadas para el mismo envío son imposibles (índice único).
  const [{ id: libre }] = await q("SELECT id::text FROM parcels WHERE state='solicitado' AND rider_id IS NULL LIMIT 1");
  await q("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp() WHERE parcel_id=$1 AND state='pendiente'", [libre]);
  const intentos = await Promise.allSettled([riders.beto.id, riders.caro.id].map(r => q(`INSERT INTO delivery_offers(carrier_id,rider_id,parcel_id,expires_at)
    VALUES($1,$2,$3,clock_timestamp()+interval '60 seconds')`, [ALIADO, r, libre])));
  assert.ok(intentos.filter(i => i.status === "fulfilled").length <= 1);
  void creados;
});

test("029 AC-05 · suspensión y baja: no se suspende con viaje en curso; la baja borra datos personales y el acceso", async () => {
  const [{ rider_id: enViaje }] = await q("SELECT rider_id FROM parcels WHERE state='aceptado' AND rider_id IS NOT NULL LIMIT 1");
  const clave = Object.keys(riders).find(k => riders[k].id === enViaje);
  assert.equal((await despacho("repartidores/" + enViaje, "POST", { accion: "suspender", motivo: "Prueba" })).body.code, "REPARTIDOR_EN_VIAJE");
  assert.equal((await despacho("repartidores/" + enViaje, "POST", { accion: "suspender" })).status, 400, "requiere motivo");
  const libre = Object.values(riders).find(r => r.id !== enViaje).id;
  const susp = await despacho("repartidores/" + libre, "POST", { accion: "suspender", motivo: "Documentos por renovar" });
  assert.equal(susp.status, 200);
  const claveLibre = Object.keys(riders).find(k => riders[k].id === libre);
  assert.equal((await comoRider(claveLibre, "turno")).status, 401, "sesiones cerradas");
  assert.equal((await llamar(rutaOperador, "operador", null, "sesion", "POST", { login: riders[claveLibre].usuario, password: "Reparto-Ficticio-29" })).status, 401);
  assert.equal((await q("SELECT count(*)::int AS n FROM delivery_offers WHERE rider_id=$1 AND state='pendiente'", [libre]))[0].n, 0);
  assert.equal((await despacho("repartidores/" + libre, "POST", { accion: "reactivar" })).status, 200);
  assert.equal((await despacho("repartidores/" + libre, "POST", { accion: "capacidad", capacidad: 2 })).status, 200);
  assert.equal((await despacho("repartidores/" + libre, "POST", { accion: "capacidad", capacidad: 9 })).status, 400);

  // Baja por la administración, auditada y anonimizada.
  const otro = await llamarAdmin("repartidores", "POST", { operador: ALIADO, nombre: "Dario Ficticio", usuario: "dario.reparto", celular: "966100004",
    vehiculo: "a pie", documento: "40000004" });
  assert.equal(otro.status, 201, JSON.stringify(otro.body));
  const baja = await llamarAdmin("repartidores/" + otro.body.id, "PATCH", { accion: "baja", motivo: "Dejó de trabajar con el operador" });
  assert.equal(baja.status, 200);
  const [d] = await q("SELECT status, login, phone, doc_number, name FROM delivery_riders WHERE id=$1", [otro.body.id]);
  assert.deepEqual(d, { status: "baja", login: null, phone: null, doc_number: null, name: "Dario Ficticio" });
  const auditoria = await q("SELECT accion FROM admin_audit WHERE entidad='repartidor' AND entidad_id=$1 ORDER BY id", [otro.body.id]);
  assert.deepEqual(auditoria.map(a => a.accion), ["alta_repartidor", "baja_repartidor"]);
  assert.equal(JSON.stringify(await q("SELECT despues FROM admin_audit WHERE entidad='repartidor'")).includes("966100004"), false);
  const vista = await llamarAdmin("repartidores");
  assert.equal(vista.status, 200);
  assert.ok(vista.body.repartidores.find(r => r.id === otro.body.id && r.estado === "baja"));
  assert.ok(Array.isArray(vista.body.sinRepartidor));
  assert.equal((await llamarAdmin("repartidores/" + otro.body.id, "PATCH", { accion: "reactivar" })).status, 409);
  void clave;
});

test("029 AC-06 · ganancia, efectivo y cuadre por repartidor, consistentes con la liquidación del operador", async () => {
  await q("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp() WHERE state='pendiente'");
  await q("UPDATE parcels SET state='cancelado', closed_at=now() WHERE state IN ('solicitado','aceptado')");
  await q("UPDATE delivery_trips SET state='cancelado' WHERE state IN ('solicitado','aceptado')");
  await q("UPDATE delivery_riders SET capacity=1");
  const ana = riders.ana;
  // La suspensión de AC-05 cerró sesiones: vuelve a entrar.
  ana.cookie = (await llamar(rutaOperador, "operador", null, "sesion", "POST", { login: ana.usuario, password: "Reparto-Ficticio-29" })).cookie.split(";")[0];
  // Pedido en efectivo para Ana.
  const v = await pedido();
  assert.equal((await despacho("viajes/" + v.ref + "/asignar", "POST", { repartidor: ana.id })).status, 200);
  await q("UPDATE orders SET status='listo' WHERE id=$1", [v.id]);
  assert.equal((await comoRider("ana", "viajes/" + v.ref, "POST", { estado: "retirado", intento: randomUUID() })).status, 200);
  assert.equal((await comoRider("ana", "viajes/" + v.ref + "/posicion", "POST", { lat: -13.161, lng: -74.224 })).status, 200);
  assert.equal((await comoRider("ana", "viajes/" + v.ref, "POST", { estado: "entregado", intento: randomUUID() })).status, 200);
  // Envío pagado con Yape para Ana: gana su parte, no lleva efectivo.
  const e = await envio("yape");
  assert.equal((await despacho("envios/" + e.referencia + "/asignar", "POST", { repartidor: ana.id })).status, 200);
  for (const estado of ["recogido", "entregado"])
    assert.equal((await comoRider("ana", "envios/" + e.referencia, "POST", { estado, intento: randomUUID() })).status, 200);

  const [esperado] = await q(`SELECT (o.total_cents+t.fee_cents)::int AS efectivo, t.carrier_cents AS ganancia FROM orders o JOIN delivery_trips t ON t.order_id=o.id WHERE o.id=$1`, [v.id]);
  const [pe] = await q("SELECT carrier_cents FROM parcels WHERE reference=$1", [e.referencia]);
  const turno = await comoRider("ana", "turno");
  assert.equal(turno.body.hoy.viajes, 1);
  assert.equal(turno.body.hoy.envios, 1);
  assert.equal(turno.body.hoy.efectivoCentimos, esperado.efectivo);
  assert.equal(turno.body.hoy.gananciaCentimos, esperado.ganancia + pe.carrier_cents);

  const cuadre = await despacho("cuadre");
  const fila = cuadre.body.repartidores.find(r => r.id === ana.id);
  assert.equal(fila.efectivoCentimos, esperado.efectivo);
  const fecha = cuadre.body.fecha;
  // 030 · El repartidor retiene lo que ganó hoy (viaje + Envío pagado con Yape) y rinde el resto del efectivo.
  const aRendir = esperado.efectivo - esperado.ganancia - pe.carrier_cents;
  assert.equal(fila.aRendirCentimos, aRendir);
  assert.equal((await despacho("cuadre", "POST", { repartidor: ana.id, fecha, recibidoCentimos: aRendir - 100 })).body.code, "NOTA_REQUERIDA");
  assert.equal((await despacho("cuadre", "POST", { repartidor: ana.id, fecha, recibidoCentimos: esperado.efectivo })).body.code, "NOTA_REQUERIDA", "rendir todo sin retener la ganancia es una diferencia");
  const cierre = await despacho("cuadre", "POST", { repartidor: ana.id, fecha, recibidoCentimos: aRendir });
  assert.equal(cierre.status, 200);
  assert.equal(cierre.body.diferenciaCentimos, 0);
  assert.equal(cierre.body.efectivoCentimos, esperado.efectivo);
  assert.equal((await despacho("cuadre", "POST", { repartidor: ana.id, fecha, recibidoCentimos: aRendir })).body.repetido, true);
  assert.equal((await despacho("cuadre", "POST", { repartidor: ana.id, fecha, recibidoCentimos: 1 })).body.code, "CUADRE_CERRADO");
  // La liquidación del operador (003) cuenta el mismo viaje: la suma por repartidor cuadra con lo del operador.
  const [liq] = await q("SELECT count(*)::int AS n FROM entregas_para_liquidar WHERE referencia=$1", [v.ref]);
  assert.equal(liq.n, 1);
  const operadorHoy = await despacho("turno");
  const sumaRepartidores = cuadre.body.repartidores.reduce((s, r) => s + r.gananciaCentimos, 0);
  assert.equal(sumaRepartidores, operadorHoy.body.hoy.gananciaCentimos);
});

test("029 AC-07 · si el despachador llena el cupo de un repartidor, su oferta pendiente pasa al acto a otro", async () => {
  await q("UPDATE delivery_offers SET state='retirada', responded_at=clock_timestamp() WHERE state='pendiente'");
  await q("UPDATE parcels SET state='cancelado', closed_at=now() WHERE state IN ('solicitado','aceptado','recogido')");
  await q("UPDATE delivery_trips SET state='cancelado' WHERE state IN ('solicitado','aceptado','retirado')");
  await q("UPDATE delivery_riders SET capacity=1, on_shift=(status='activo'), available_since=now() WHERE status='activo'");
  for (const k of ["ana", "beto", "caro"])
    riders[k].cookie = (await llamar(rutaOperador, "operador", null, "sesion", "POST", { login: riders[k].usuario, password: "Reparto-Ficticio-29" })).cookie.split(";")[0];
  const a = await envio(), b = await envio();
  const ofA = await ofertaDe(a.referencia);
  assert.ok(ofA, "el primer envío tiene oferta");
  // El despachador asigna el otro envío justo al repartidor que tiene la oferta de A.
  const otroRef = (await ofertaDe(b.referencia))?.rider === ofA.rider ? null : b.referencia;
  assert.ok(otroRef);
  assert.equal((await despacho("envios/" + otroRef + "/asignar", "POST", { repartidor: ofA.rider })).status, 200);
  const nueva = await ofertaDe(a.referencia);
  assert.ok(nueva, "la oferta de A sigue viva");
  assert.notEqual(nueva.rider, ofA.rider, "y ahora la tiene otro repartidor");
  const [vieja] = await q("SELECT state, reason FROM delivery_offers WHERE id=$1", [ofA.id]);
  assert.deepEqual(vieja, { state: "retirada", reason: "Asignado a otro viaje por el despachador" });
});
