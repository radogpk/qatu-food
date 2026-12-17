import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { before, after, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { openCart, reviewCart, confirmOrder } from "../../src/compra-servidor/compras.ts";

const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "next/server") return next("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return next(specifier + ".ts", context);
  return next(specifier, context);
} });
const { consultar, registrar } = await import("../../src/liquidaciones/periodo.ts");
const { importes } = await import("../../src/liquidaciones/modelo.ts");
const { autenticar } = await import("../../src/gestion/sesion.ts");
const { getPool } = await import("../../src/lib/db.ts");
const http = await import("../../src/app/api/v1/liquidaciones/route.ts");
hook.deregister();

const a = { rol: "dueno", login: "dueno.a", sede: "A1", nombreSede: "Sede A1" };
const b = { rol: "dueno", login: "dueno.b", sede: "B1", nombreSede: "Sede B1" };
let base;
before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

async function muestra(actor, diaHora, canal = "marketplace", modo = "entregado") {
  const sede = actor.sede;
  const { rows } = await base.pool.query("SELECT market_entry_token, direct_entry_token FROM branches WHERE id=$1", [sede]);
  const entrada = canal === "directo" ? rows[0].direct_entry_token : rows[0].market_entry_token;
  const { cartToken } = await openCart(base.pool, { branchId: sede, entryToken: entrada });
  const { revision } = await reviewCart(base.pool, { cartToken, items: [{ productId: sede === "A1" ? "A-P01" : "B-P01", quantity: 1 }] });
  const { reference } = await confirmOrder(base.pool, { cartToken, revision, intento: randomUUID(), nombre: "Comprador ficticio", contacto: "000000000" });
  // Inyectar una hora estable de entrega para ejercer el cambio de día en Lima.
  // El ensayo de navegador crea sus entregas por las interfaces reales del turno.
  if (modo !== "recojo") {
    await base.pool.query(`INSERT INTO delivery_trips(order_id,carrier_id,zone,slot,service_date,destination,state,fee_cents,carrier_cents,delivered_at)
      SELECT id,'aliado-demo','Centro','Almuerzo',$2::timestamptz AT TIME ZONE 'America/Lima','Prueba 100',$3,900,800,
      CASE WHEN $3='entregado' THEN $2::timestamptz END FROM orders WHERE reference=$1`, [reference, diaHora, modo]);
  }
  return reference;
}

test("L01 · filtra sede, día de Lima y entregas completadas, excluye recojos y protege los fondos por rol", async () => {
  const dia = "2026-08-01", fecha = "2026-08-02T04:59:59Z";
  const [ref] = await Promise.all([muestra(a,fecha), muestra(a,"2026-08-02T05:00:00Z"), muestra(b,fecha),
    muestra(a,fecha,"directo","solicitado"), muestra(a,fecha,"directo","recojo")]);
  const periodo = await consultar(base.pool, a, dia);
  assert.deepEqual(periodo.pendientes.map(p => p.referencia), [ref]);
  for (const rol of ["encargado", "cocina"]) {
    await assert.rejects(consultar(base.pool, { ...a, rol }, dia), { status: 403 });
    await assert.rejects(registrar(base.pool,{ ...a, rol },{ dia,accion:"rendir",referencia:ref,centimos:0 }), { status: 403 });
  }
  await assert.rejects(registrar(base.pool,b,{ dia,accion:"rendir",referencia:ref,centimos:0 }), { status: 404 });
  await assert.rejects(consultar(base.pool,a,"2026-02-30"), { status:400 });
});

test("L02 · dos saldos opuestos no permiten cerrar; cada ajuste conserva la rendición original", async () => {
  const dia = "2026-08-04", fecha = dia + "T20:00:00Z";
  const directo = await muestra(a,fecha,"directo"), mercado = await muestra(a,fecha);
  const op = (accion,otros) => registrar(base.pool,a,{dia,accion,...otros});
  const leer = () => consultar(base.pool,a,dia);
  const original = await leer();
  await assert.rejects(op("cerrar",{firma:original.firma}),{status:409});
  await Promise.all([op("rendir",{referencia:directo,centimos:4800}),op("rendir",{referencia:directo,centimos:4800})]);
  await op("rendir",{referencia:mercado,centimos:5000});
  const mixto = await leer();
  assert.equal(importes(mixto.pendientes).saldo,0);
  await assert.rejects(op("cerrar",{firma:mixto.firma}),{status:409});
  await assert.rejects(op("rendir",{referencia:mercado,centimos:4900}),{status:409});
  await assert.rejects(op("ajustar",{referencia:directo,centimos:40,motivo:"Recuento"}),{status:409});
  await assert.rejects(op("ajustar",{referencia:directo,centimos:100,motivo:" "}),{status:400});
  await op("ajustar",{referencia:directo,centimos:100,motivo:"Se rindió S/ 1 adicional"});
  await op("ajustar",{referencia:mercado,centimos:-100,motivo:"Devolución comprobada"});
  await assert.rejects(op("cerrar",{firma:mixto.firma}),{status:409});
  const listo = await leer();
  const [c1,c2] = await Promise.all([op("cerrar",{firma:listo.firma}),op("cerrar",{firma:listo.firma})]);
  assert.equal(c1.corte,c2.corte);
  const cerrado = await leer();
  assert.equal(cerrado.cortes.length,1); assert.equal(cerrado.pendientes.length,0);
  assert.deepEqual(importes(cerrado.cortes[0].lineas), {esperado:9800,comercio:7840,operador:1600,plataforma:360,promocion:0,rendido:9800,ajuste:0,saldo:0});
  const l = cerrado.cortes[0].lineas.find(f=>f.referencia === directo);
  assert.equal(l.rendido,4800); assert.equal(l.ajuste,100); assert.equal(l.ajustadoPor,a.login);
  await op("ajustar",{referencia:directo,centimos:100,motivo:"Se rindió S/ 1 adicional"});
  await assert.rejects(op("ajustar",{referencia:directo,centimos:100,motivo:"Otro motivo"}),{status:409});
});

test("L03 · el cierre conserva las referencias pactadas cuando llega otra entrega en el mismo día", async () => {
  const dia = "2026-08-05", fecha = dia + "T18:00:00Z";
  const op = (accion,mas) => registrar(base.pool,a,{dia,accion,...mas});
  const primera = await muestra(a,fecha);
  await op("rendir",{referencia:primera,centimos:4900});
  const pendiente = await consultar(base.pool,a,dia);
  const uno = await op("cerrar",{firma:pendiente.firma});
  const segunda = await muestra(a,fecha,"directo");
  assert.equal((await op("cerrar",{firma:pendiente.firma})).corte,uno.corte);
  await op("rendir",{referencia:segunda,centimos:4900});
  const suplemento = await consultar(base.pool,a,dia);
  assert.deepEqual(suplemento.pendientes.map(f => f.referencia),[segunda]);
  const dos = await op("cerrar",{firma:suplemento.firma});
  assert.notEqual(uno.corte,dos.corte);
  const final = await consultar(base.pool,a,dia);
  assert.deepEqual(final.cortes.map(c=>[c.numero,c.lineas[0].referencia]),[[2,segunda],[1,primera]]);
  assert.equal((await consultar(base.pool,b,dia)).cortes.length,0);
});

test("L04 · la API exige sesión y sede propias, restringe escrituras y protege constancias de terceros", async () => {
  const dia = "2026-08-09", fecha = dia + "T18:00:00Z";
  const ref = await muestra(a,fecha);
  const llamada = (query, metodo = "GET", token, data, origin) => {
    const headers = new Headers({ "content-type":"application/json" });
    if (token) headers.set("cookie","ayp_gestion=" + token);
    if (origin) headers.set("origin",origin);
    const request = new NextRequest("http://localhost/api/v1/liquidaciones?dia=" + dia + query,
      {method:metodo,headers,body:data ? JSON.stringify(data) : undefined});
    return http[metodo](request);
  };
  const [dueno,ajeno,encargado] = await Promise.all(["dueno.a","dueno.b","encargado.a"].map(u=>autenticar(u,"SoloLocal-001!")));
  assert.equal((await llamada("")).status,401);
  assert.equal((await llamada("","GET",encargado)).status,403);
  assert.equal((await llamada("&sede=B1","GET",dueno)).status,403);
  const movimiento = {dia,accion:"rendir",referencia:ref,centimos:4900};
  assert.equal((await llamada("","POST",dueno,movimiento,"http://otra.test")).status,403);
  assert.equal((await llamada("","POST",dueno,movimiento,"http://localhost")).status,200);
  const {firma} = await (await llamada("","GET",dueno)).json();
  const {corte} = await (await llamada("","POST",dueno,{dia,accion:"cerrar",firma})).json();
  assert.ok(corte);
  const descarga = await llamada("&corte="+corte,"GET",dueno);
  assert.equal(descarga.status,200);
  assert.match(descarga.headers.get("content-disposition"),/attachment/);
  assert.equal((await descarga.json()).lineas[0].referencia,ref);
  assert.equal((await llamada("&corte="+corte,"GET",ajeno)).status,404);
});
