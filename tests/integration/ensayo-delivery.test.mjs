import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { importMerchants, demoMerchants } from "../../scripts/db.mjs";
import { catalogoEnsayo, cotizar, solicitar, turno, operar } from "../../src/ensayo-delivery/laboratorio.ts";

let db;
let pool;
const dueno = { login:"dueno.a", sede:"A1", rol:"dueno" };
const socioSimulado = { login:"encargado.a", sede:"A1", rol:"encargado" };
const duenoB = { login:"dueno.b", sede:"B1", rol:"dueno" };

before(async () => {
  db = await baseTemporal();
  pool = db.pool;
  const client = await pool.connect();
  try { await importMerchants(client,await demoMerchants(),true); } finally { client.release(); }
});
after(async () => { if (db) await db.close(); });
function compra(dia, overrides = {}) {
  return { clave:randomUUID(),sede:"A1",producto:"A-P01",cantidad:1,origen:"directo",zona:"Centro",franja:"Almuerzo",dia,...overrides };
}
async function nueva(dia, overrides) {
  const quote = await cotizar(pool,compra(dia,overrides));
  return solicitar(pool,{clave:randomUUID(),token:quote.token});
}
async function accion(actor, referencia, estado, extra) {
  return operar(pool,actor,referencia,{clave:randomUUID(),accion:estado,...extra});
}
async function registro(actor, referencia) {
  return (await turno(pool,actor)).viajes.find(v => v.referencia === referencia);
}

test("D01 / cotización vigente por sede, convenio ficticio, precio y cobertura", async () => {
  const catalogo = await catalogoEnsayo(pool);
  assert.equal(catalogo.productos.length,4);
  assert.equal(catalogo.franjas.length,4);
  assert.ok(!("operador" in catalogo.franjas[0]));
  const input = compra("2031-01-10");
  const quote = await cotizar(pool,input);
  assert.deepEqual(await cotizar(pool,input),quote);
  assert.equal(quote.total,4900);
  assert.ok(!("operador" in quote));
  await assert.rejects(cotizar(pool,{...input,cantidad:2}),{status:409});
  await assert.rejects(cotizar(pool,compra("2031-01-10",{zona:"Fuera de cobertura"})),{status:409});
  await assert.rejects(cotizar(pool,compra("2031-01-10",{producto:"B-P01"})),{status:409});
  await pool.query("UPDATE products SET available=false WHERE id='A-P01'");
  await assert.rejects(solicitar(pool,{clave:randomUUID(),token:quote.token}),{status:409});
  await pool.query("UPDATE products SET available=true WHERE id='A-P01'");
  await pool.query("UPDATE ensayo_repartos SET vence=now()-interval '1 minute' WHERE token=$1",[quote.token]);
  await assert.rejects(solicitar(pool,{clave:randomUUID(),token:quote.token}),{status:409});
});

test("D02 / dos sedes compiten por un cupo compartido; dos avisos no asignan dos viajes", async () => {
  const dia = "2031-01-11";
  const quote = await cotizar(pool,compra(dia,{franja:"Noche"}));
  const input = {clave:randomUUID(),token:quote.token};
  const [a,repetida] = await Promise.all([solicitar(pool,input),solicitar(pool,input)]);
  assert.deepEqual(a,repetida);
  const otra = await cotizar(pool,compra(dia,{franja:"Noche"}));
  await assert.rejects(solicitar(pool,{clave:input.clave,token:otra.token}),{status:409});
  const b = await nueva(dia,{sede:"B1",producto:"B-P01",franja:"Noche",origen:"marketplace"});
  const aviso = {clave:randomUUID(),accion:"aceptar"};
  await Promise.all([operar(pool,dueno,a.referencia,aviso),operar(pool,dueno,a.referencia,aviso),accion(duenoB,b.referencia,"aceptar")]);
  const vA = await registro(dueno,a.referencia);
  const vB = await registro(duenoB,b.referencia);
  assert.deepEqual([vA.estado,vB.estado].sort(),["aceptado","rechazado"]);
  assert.match(vA.estado==="rechazado"?vA.motivo:vB.motivo,/cupo/);
  const usados = await pool.query("SELECT ocupados FROM ensayo_cupos WHERE zona='Centro' AND franja='Noche' AND dia=$1",[dia]);
  assert.equal(usados.rows[0].ocupados,1);
  await assert.rejects(cotizar(pool,compra(dia,{franja:"Noche"})),{status:409});
  await assert.rejects(operar(pool,dueno,a.referencia,{...aviso,accion:"rechazar",motivo:"Cambio"}),{status:409});
});

test("D03 / permisos por sede, negocio y rol, diferencias y corrección única", async () => {
  const { referencia } = await nueva("2031-01-12");
  for (const step of ["aceptar","retirar","entregar"]) await accion(socioSimulado,referencia,step);
  const cierre = {clave:randomUUID(),accion:"cerrar",importe:4800};
  await assert.rejects(operar(pool,socioSimulado,referencia,cierre),{status:403});
  await assert.rejects(operar(pool,duenoB,referencia,cierre),{status:404});
  await assert.rejects(turno(pool,{...dueno,rol:"cocina"}),{status:403});
  assert.equal(await registro(duenoB,referencia),undefined);
  assert.ok(!("finanzas" in await registro(socioSimulado,referencia)));
  await Promise.all([operar(pool,dueno,referencia,cierre),operar(pool,dueno,referencia,cierre)]);
  let finanzas = (await registro(dueno,referencia)).finanzas;
  assert.deepEqual([finanzas.esperado,finanzas.comercio,finanzas.operador,finanzas.despacho,finanzas.comision,finanzas.diferencia],[4900,4000,800,100,0,-100]);
  const ajuste = {clave:randomUUID(),accion:"ajustar",importe:100,motivo:"Rendición adicional simulada"};
  await assert.rejects(operar(pool,dueno,referencia,{...ajuste,importe:-100}),{status:409});
  await Promise.all([operar(pool,dueno,referencia,ajuste),operar(pool,dueno,referencia,ajuste)]);
  await assert.rejects(operar(pool,dueno,referencia,{...ajuste,clave:randomUUID()}),{status:409});
  finanzas = (await registro(dueno,referencia)).finanzas;
  assert.equal(finanzas.rendido,4800);
  assert.equal(finanzas.ajuste,100);
  assert.equal(finanzas.diferencia,0);
});

test("D04 / marketplace, cierre exacto y preservación del historial de la venta", async () => {
  const {referencia} = await nueva("2031-01-13",{origen:"marketplace"});
  for (const step of ["aceptar","retirar","entregar"]) await accion(dueno,referencia,step);
  await accion(dueno,referencia,"cerrar",{importe:4900});
  const v = await registro(dueno,referencia);
  assert.equal(v.origen,"marketplace");
  assert.deepEqual([v.finanzas.comercio,v.finanzas.operador,v.finanzas.despacho,v.finanzas.comision,v.finanzas.diferencia],
    [3840,800,100,160,0]);
  assert.equal((await pool.query("SELECT count(*)::int n FROM orders")).rows[0].n,0);
  assert.equal((await pool.query("SELECT count(*)::int n FROM ledger")).rows[0].n,0);
});

test("D05 / rechazo fundamentado e incidencia antes y después del retiro", async () => {
  const dia = "2031-01-14";
  const a = await nueva(dia);
  await assert.rejects(accion(dueno,a.referencia,"rechazar"),{status:400});
  await accion(dueno,a.referencia,"rechazar",{motivo:"Zona no disponible en esta simulación"});
  assert.equal((await registro(dueno,a.referencia)).estado,"rechazado");
  const b = await nueva(dia);
  await accion(dueno,b.referencia,"aceptar");
  await accion(dueno,b.referencia,"incidencia",{motivo:"Sin moto antes del retiro"});
  let capacity = await pool.query("SELECT ocupados FROM ensayo_cupos WHERE dia=$1",[dia]);
  assert.equal(capacity.rows[0].ocupados,0);
  const c = await nueva(dia);
  await accion(dueno,c.referencia,"aceptar");
  await accion(dueno,c.referencia,"retirar");
  await accion(dueno,c.referencia,"incidencia",{motivo:"Ensayo de devolución pendiente"});
  assert.equal((await registro(dueno,c.referencia)).estado,"incidencia");
  await assert.rejects(accion(dueno,c.referencia,"cerrar",{importe:4900}),{status:409});
  capacity = await pool.query("SELECT ocupados FROM ensayo_cupos WHERE dia=$1",[dia]);
  assert.equal(capacity.rows[0].ocupados,1);
});
