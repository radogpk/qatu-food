import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before,after,test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants,importMerchants } from "../../scripts/db.mjs";
import { registrar } from "../../scripts/corte-negocio.mjs";
import { evaluar } from "../../scripts/evaluar-corredor.mjs";
import { openCart,reviewCart,confirmOrder } from "../../src/compra-servidor/compras.ts";

const alcance={desde:"2026-10-26",hasta:"2026-11-01",sedes:["A1","B1"],operador:"aliado-demo",zona:"Centro",franja:"Almuerzo"};
const fecha="2026-10-28", prevista=fecha+"T13:00:00-05:00", inicio=fecha+"T12:00:00-05:00", acuerdo=fecha+"T10:00:00-05:00";
let base, observaciones;
before(async()=>{
  base=await baseTemporal();
  const conn=await base.pool.connect();
  try { await importMerchants(conn,await demoMerchants(),true); } finally { conn.release(); }
  async function viaje(estado,final,sede="A1",zona="Centro") {
    const {rows:[s]}=await base.pool.query("SELECT market_entry_token FROM branches WHERE id=$1",[sede]);
    const {cartToken}=await openCart(base.pool,{branchId:sede,entryToken:s.market_entry_token});
    const {revision}=await reviewCart(base.pool,{cartToken,items:[{productId:sede==="A1" ? "A-P01":"B-P01",quantity:1}]});
    const {reference}=await confirmOrder(base.pool,{cartToken,revision,intento:randomUUID(),nombre:"Turno ficticio",contacto:"000000000"});
    const {rows:[row]}=await base.pool.query(`INSERT INTO delivery_trips(order_id,carrier_id,zone,slot,service_date,destination,state,fee_cents,carrier_cents,created_at,delivered_at)
      SELECT id,'aliado-demo',$1,'Almuerzo',$2,'Dirección de ensayo',$3,900,800,$4,$5 FROM orders WHERE reference=$6 RETURNING order_id`,
      [zona,fecha,estado,acuerdo,estado==="entregado"?final:null,reference]);
    const eventos=[["solicitado",acuerdo]];
    if (estado!=="rechazado") eventos.push(["aceptado",fecha+"T10:10:00-05:00"]);
    if (estado!=="aceptado") eventos.push([estado,final]);
    for (const [paso,instante] of eventos) await base.pool.query("INSERT INTO delivery_events(order_id,state,actor,created_at) VALUES($1,$2,'ensayo',$3)",[row.order_id,paso,instante]);
    return reference;
  }
  const enHora=await viaje("entregado",prevista), tarde=await viaje("entregado",fecha+"T14:00:00-05:00","B1");
  const problema=await viaje("incidencia",prevista), futuro=await viaje("aceptado",null), fuera=await viaje("entregado","2026-11-02T00:00:00-05:00");
  const rechazo=await viaje("rechazado",inicio);
  await viaje("entregado",prevista,"A1","Otra zona");
  await registrar(base.pool,{referencia:"REC-A",comercio:"A",fecha,concepto:"renovacion",centimos:9900,detalle:"Prueba A"});
  await registrar(base.pool,{referencia:"REC-B",comercio:"B",fecha,concepto:"renovacion",centimos:7000,detalle:"Prueba B"});
  await registrar(base.pool,{referencia:"AJ-A",fecha:"2026-11-03",revierte:"REC-A",detalle:"Corrección posterior al corte"});
  const solicitud=(referencia,resultado)=>({referencia,resultado,sede:"A1",fechaServicio:fecha,recibidaEn:acuerdo,fuente:"Turno ficticio observado"});
  observaciones={version:1,alcance,plazos:[enHora,tarde,problema,fuera,futuro].map(referencia=>({
    referencia,pactadoEn:acuerdo,inicio,fin:referencia===futuro ? "2026-11-02T12:00:00-05:00":prevista,fuente:"Confirmación ficticia del comprador"})),
    solicitudes:{coberturaCompleta:true,fuente:"Conteo ficticio del turno",registros:[
      solicitud(rechazo,"sin_cupo"),solicitud("Solicitud-extra-1","sin_cupo"),solicitud("Solicitud-extra-2","otra")]},
    renovaciones:{coberturaCompleta:true,fuente:"Ficha ficticia de contratos",registros:["A","B"].map(comercio=>({
      comercio,vencimiento:fecha,precioCentimos:9900,comprobante:"REC-"+comercio,fuente:"Contrato ficticio"}))}};
});
after(async()=>{if(base) await base.close();});
test("E01 · sin observación de campo mantiene conteos locales y porcentajes pendientes",async()=>{
  const r=await evaluar(base.pool,alcance,null);
  assert.equal(r.reparto.solicitudesRegistradas,6);
  assert.equal(r.reparto.aceptadasAlCorte,5);
  assert.equal(r.reparto.entregadasDeLasAceptadasAlCorte,2);
  assert.equal(r.reparto.aceptadasSinPlazoVerificable,5);
  for(const p of [r.reparto.puntualidad,r.reparto.cumplimiento,r.reparto.faltaDeCupo,r.renovacion]) assert.equal(p.porcentaje,null);
});
test("E02 · cohorte vencida, corte histórico, comprobantes al precio acordado y solicitudes únicas",async()=>{
  const r=await evaluar(base.pool,alcance,observaciones);
  const par=p=>[p.numerador,p.denominadorObservado,p.porcentaje];
  assert.deepEqual(par(r.reparto.cumplimiento),[2,4,50]); assert.deepEqual(par(r.reparto.puntualidad),[1,2,50]);
  assert.equal(r.reparto.aceptadasConPlazoAunVigente,1); assert.deepEqual(par(r.reparto.faltaDeCupo),[2,8,25]);
  assert.deepEqual(par(r.renovacion),[1,2,50]); assert.equal(r.renovacion.comprobantesSinConciliar[0].comercio,"B");
  assert.deepEqual(r.actividadSemanalDeSedesSeleccionadas,[{lunes:"2026-10-26",pedidos:3,comerciosActivos:2}]);
});
test("E03 · rechaza otra cobertura, observaciones repetidas, plazo reconstruido tras la entrega y doble uso de un recibo",async()=>{
  const mod=()=>structuredClone(observaciones);
  const err=(d,patron)=>assert.rejects(evaluar(base.pool,alcance,d),patron);
  let o=mod(); o.alcance.zona="Norte"; await err(o,/alcance/);
  o=mod(); o.solicitudes.registros.push(o.solicitudes.registros[0]); await err(o,/duplicado/);
  o=mod(); o.plazos[0].pactadoEn="2026-10-28T13:00:01-05:00"; await err(o,/preceder/);
  o=mod(); o.renovaciones.registros[1].comprobante="REC-A"; await err(o,/duplicado/);
  o=mod(); o.renovaciones.registros[1].comprobante="recibo-no-encontrado"; assert.equal((await evaluar(base.pool,alcance,o)).renovacion.porcentaje,null);
});
test("E04 · alcance conocido sin solicitudes ni contratos produce denominador cero",async()=>{
  const filtro={...alcance,franja:"Noche"};
  const vacio={version:1,alcance:filtro,plazos:[],solicitudes:{coberturaCompleta:true,fuente:"Turno observado",registros:[]},
    renovaciones:{coberturaCompleta:true,fuente:"Registro observado",registros:[]}};
  const r=await evaluar(base.pool,filtro,vacio);
  for(const p of [r.reparto.cumplimiento,r.reparto.puntualidad,r.reparto.faltaDeCupo,r.renovacion]) {
    assert.equal(p.estado,"sin denominador"); assert.equal(p.porcentaje,null);
  }
});
