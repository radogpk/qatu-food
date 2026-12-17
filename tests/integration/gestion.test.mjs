import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { openCart, reviewCart, confirmOrder, trackOrder } from "../../src/compra-servidor/compras.ts";

// Next resuelve estas rutas del proyecto durante la compilación. Node ejecuta las
// mismas funciones y handlers directamente, sin abrir otro servidor de desarrollo.
const resolucion = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const route = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
const { getPool } = await import("../../src/lib/db.ts");
resolucion.deregister();

let base;
let dueno, encargado, cocina, otro;
const clave = "SoloLocal-001!";
async function llamar(url, method = "GET", cookie = "", datos, origin) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (datos) headers.set("content-type", "application/json");
  if (origin) headers.set("origin", origin);
  const request = new NextRequest("http://localhost/api/v1/gestion/" + url, { method, headers, body: datos ? JSON.stringify(datos) : undefined });
  const respuesta = await route[method](request, { params: Promise.resolve({ ruta: url.split("?")[0].split("/") }) });
  return { respuesta, body: await respuesta.json(), status: respuesta.status };
}
async function login(usuario) {
  const { respuesta, status } = await llamar("sesion", "POST", "", { login: usuario, password: clave });
  assert.equal(status, 200);
  const cabecera = respuesta.headers.get("set-cookie");
  assert.match(cabecera, /HttpOnly/i);
  return cabecera.split(";")[0];
}
before(async () => {
  base = await baseTemporal();
  const client = await base.pool.connect();
  try { await importMerchants(client, await demoMerchants(), true); } finally { client.release(); }
  process.env.DATABASE_URL = base.databaseUrl;
  [dueno, encargado, cocina, otro] = await Promise.all(["dueno.a","encargado.a","cocina.a","dueno.b"].map(login));
});
after(async () => { if (base) { if (globalThis.aypPool) await getPool().end(); await base.close(); } });

async function pedir(directo, branch = "A1", id = "A-P01", cantidad = 1) {
  const { rows } = await base.pool.query("SELECT direct_entry_token,market_entry_token FROM branches WHERE id=$1", [branch]);
  const { cartToken } = await openCart(base.pool, { branchId: branch, entryToken: directo ? rows[0].direct_entry_token : rows[0].market_entry_token });
  const { revision } = await reviewCart(base.pool, { cartToken, items: [{ productId: id, quantity: cantidad }] });
  return confirmOrder(base.pool, { cartToken, revision, intento: randomUUID(), nombre: "Cliente de ensayo", contacto: "contacto ficticio" });
}
function transicion(pedido, cookie, estado, extra = {}) {
  return llamar("pedidos/" + pedido.reference + "/estado", "POST", cookie, { estado, ...extra });
}
async function listo(pedido) {
  for (const [cookie, destino] of [[encargado,"confirmado"],[cocina,"en preparación"],[cocina,"listo"]]) {
    const res = await transicion(pedido, cookie, destino);
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }
}
async function cobro(pedido) {
  const resultado = await transicion(pedido, encargado, "recogido", { cobroConfirmado: true });
  assert.equal(resultado.status, 200, JSON.stringify(resultado.body));
  return resultado.body;
}
test("AC-02, AC-10 y AC-12 · sesiones, permisos, publicación de carta y diseño recuperable por comercio", async () => {
  assert.equal((await llamar("pedidos")).status, 401);
  assert.equal((await llamar("sesion","POST","",{login:"dueno.a",password:"incorrecta"})).status, 401);
  assert.equal((await llamar("resumen","GET",cocina)).status, 403);
  assert.equal((await llamar("productos/A-P01","PATCH",cocina,{ nombre:"Cambio" })).status, 403);
  assert.equal((await llamar("productos/B-P01","PATCH",dueno,{ precioCentimos:1 })).status, 404);
  assert.equal((await llamar("productos?sede=B1","GET",encargado)).status, 403);
  assert.equal((await llamar("configuracion","PATCH",encargado,{ plan:"Profesional" })).status, 403);
  assert.equal((await llamar("productos/A-P02","PATCH",encargado,{ disponible:false }, "http://otro.test")).status, 403);
  const cambio = await llamar("productos/A-P02","PATCH",encargado,{ precioCentimos:900, disponible:false });
  assert.equal(cambio.status,200);
  assert.equal(cambio.body.precioCentimos,900);
  assert.equal(cambio.body.disponible,false);
  assert.equal((await llamar("productos/B-P02","PATCH",otro,{disponible:true})).status,200);
  const inicio = await llamar("configuracion","GET",dueno);
  assert.equal((await llamar("configuracion","PATCH",dueno,{diseno:"polleria-v2"})).body.diseno, "polleria-v2");
  assert.equal((await llamar("configuracion","GET",otro)).body.diseno, "pizzeria-v1");
  assert.equal((await llamar("configuracion","PATCH",dueno,{diseno:inicio.body.diseno})).body.diseno, inicio.body.diseno);
  const sesion = await login("dueno.a");
  assert.equal((await llamar("sesion","DELETE",sesion)).status,200);
  assert.equal((await llamar("sesion","GET",sesion)).status,401);
});
test("AC-03, AC-04, AC-05 y AC-10 · los dos canales completan un turno con reintento concurrente", async () => {
  const antes = (await llamar("resumen","GET",dueno)).body;
  const a = await pedir(true), m = await pedir(false), b = await pedir(true,"B1","B-P01");
  assert.equal((await llamar("pedidos/" + b.reference,"GET",dueno)).status, 404);
  assert.equal((await transicion(b,encargado,"confirmado")).status,404);
  const prepara = (await llamar("pedidos/" + a.reference,"GET",cocina)).body;
  assert.ok(prepara.productos.length > 0);
  for (const campo of ["origen","totalCentimos","comprador","contacto","pago","comisionCentimos","historial"]) assert.ok(!(campo in prepara));
  for (const pedido of [a,m]) {
    assert.equal((await transicion(pedido,cocina,"confirmado")).status,403);
    await listo(pedido);
    assert.equal((await transicion(pedido,cocina,"recogido",{cobroConfirmado:true})).status,403);
    assert.equal((await transicion(pedido,encargado,"recogido")).status,400);
    const [primero,repetido] = await Promise.all([cobro(pedido),cobro(pedido)]);
    assert.equal(primero.pago,"pagado en local");
    assert.equal(primero.totalCentimos,4000);
    assert.equal(primero.comisionCentimos,pedido===m?160:0);
    assert.equal(repetido.historial.filter(e => e.estado === "recogido").length,1);
    assert.equal((await trackOrder(base.pool,pedido.trackingToken)).status,"recogido");
    await assert.rejects(trackOrder(base.pool,pedido.reference));
  }
  const despues = (await llamar("resumen","GET",dueno)).body;
  assert.equal(despues.pagadoLocalCentimos-antes.pagadoLocalCentimos,8000);
  assert.equal(despues.comisionCentimos-antes.comisionCentimos,160);
});
test("AC-06 y AC-07 · cancelación, rechazo, tasa histórica y redondeo al céntimo", async () => {
  const cancelado = await pedir(false), rechazado = await pedir(false), anterior = await pedir(false);
  assert.equal((await transicion(cancelado,dueno,"recogido",{cobroConfirmado:true})).status,409);
  assert.equal((await transicion(cancelado,dueno,"confirmado")).status,200);
  assert.equal((await transicion(cancelado,dueno,"cancelado")).status,400);
  for (const [p,estado] of [[cancelado,"cancelado"],[rechazado,"rechazado"]]) {
    const res = await transicion(p,dueno,estado,{motivo:"Incidencia de ensayo"});
    assert.equal(res.body.pago,"sin cobro");
    assert.equal(res.body.comisionCentimos,0);
    const n = await base.pool.query("SELECT count(*) FROM ledger l JOIN orders o ON o.id=l.order_id WHERE reference=$1",[p.reference]);
    assert.equal(Number(n.rows[0].count),0);
  }
  assert.equal((await llamar("configuracion","PATCH",dueno,{plan:"Profesional"})).status,200);
  assert.equal((await llamar("productos/A-P01","PATCH",encargado,{precioCentimos:1025})).status,200);
  const uno = await pedir(false), dos = await pedir(false,"A1","A-P01",2);
  for (const [p,comision] of [[anterior,160],[uno,21],[dos,41]]) {
    await listo(p);
    assert.equal((await cobro(p)).comisionCentimos,comision);
  }
});
