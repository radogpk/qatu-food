process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after,before,test } from "node:test";
import { registerHooks } from "node:module";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants,importMerchants } from "../../scripts/db.mjs";
import { corte,registrar } from "../../scripts/corte-negocio.mjs";
import { confirmOrder,openCart,resumeCart,reviewCart,trackOrder } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { actuarOperador,autenticarOperador,salirOperador,sesionOperador,viajesOperador } from "../../src/despacho/operador.ts";

const resolver=registerHooks({resolve(s,c,next){
  if(s.startsWith(".") && !/\.[a-z]+$/i.test(s))return next(s+".ts",c);
  return next(s,c);
}});
const {aplicarEstado,resumen}=await import("../../src/gestion/turno.ts");
const {getPool}=await import("../../src/lib/db.ts");
resolver.deregister();
let base,pool,opciones;
const operador="aliado-demo";
const personal=(sede)=>({login:"dueno de ensayo",rol:"dueno",sede});
before(async()=>{
  base=await baseTemporal();
  pool=base.pool;
  process.env.DATABASE_URL=base.databaseUrl;
  const c=await pool.connect();
  try{await importMerchants(c,await demoMerchants(),true);}finally{c.release();}
  opciones=(await opcionesEntrega(pool,"A1")).opciones;
});
after(async()=>{if(globalThis.aypPool)await getPool().end();if(base)await base.close();});
async function carrito(branch="A1",directo=false){
  const b=(await pool.query("SELECT direct_entry_token,market_entry_token FROM branches WHERE id=$1",[branch])).rows[0];
  return (await openCart(pool,{branchId:branch,entryToken:directo?b.direct_entry_token:b.market_entry_token})).cartToken;
}
const seleccionar=(o)=>({zona:o.zona,franja:o.franja,fecha:o.fecha,direccion:"Calle de ensayo 12"});
const items=(branch)=>[{productId:branch==="A1"?"A-P01":"B-P01",quantity:1}];
async function preparar(entrega,branch="A1",directo=false){
  const cartToken=await carrito(branch,directo);
  const rev=await reviewCart(pool,{cartToken,items:items(branch),entrega});
  return {cartToken,revision:rev.revision,intento:randomUUID(),nombre:"Compradora de ensayo",contacto:"000000000"};
}
const actuar=(ref,estado,motivo)=>actuarOperador(pool,operador,ref,{estado,motivo,intento:randomUUID()});
const almuerzos=()=>opciones.filter(x=>x.franja==="Almuerzo");
const ensayoHoy=()=>opciones.find(x=>x.franja==="Ensayo local");
test("002 AC-01, AC-02 · dos canales comparten cobertura; la revisión conserva destino, precio e intento",async()=>{
  assert.deepEqual(await opcionesEntrega(pool,"C9"),{opciones:[]});
  const option=almuerzos().at(-1),entrega=seleccionar(option);
  for(const directo of [true,false]){
    const request=await preparar(entrega,"A1",directo);
    const rev=await resumeCart(pool,request.cartToken);
    assert.deepEqual(rev.entrega,entrega);
    assert.equal(rev.origin,directo?"directo":"marketplace");
    assert.equal(rev.totalCents,4900);
    const [a,b]=await Promise.all([confirmOrder(pool,request),confirmOrder(pool,request)]);
    assert.equal(a.reference,b.reference);
    assert.equal(a.totalCents,4900);
    assert.equal((await trackOrder(pool,a.trackingToken)).entrega.estado,"solicitado");
    await actuar(a.reference,"rechazado","Turno de demostración cerrado");
  }
  const token=await carrito();
  await assert.rejects(reviewCart(pool,{cartToken:token,items:items("A1"),entrega:{...entrega,zona:"Desconocida"}}),{code:"COBERTURA_NO_DISPONIBLE"});
  await assert.rejects(reviewCart(pool,{cartToken:token,items:items("A1"),entrega:{...entrega,direccion:""}}),{code:"DATOS_INVALIDOS"});
  assert.equal((await reviewCart(pool,{cartToken:token,items:items("A1")})).modo,"recojo");
});
test("002 AC-02 · al cambiar tarifa o vencer la cotización se requiere revisar; ambas sedes compiten por un solo cupo",async()=>{
  const option=opciones.filter(x=>x.franja==="Noche").at(-1),entrega=seleccionar(option);
  const a=await preparar(entrega),b=await preparar(entrega,"B1");
  await pool.query("UPDATE delivery_rules SET fee_cents=fee_cents+100 WHERE slot='Noche'");
  await assert.rejects(confirmOrder(pool,a),{code:"TARIFA_CAMBIO"});
  await pool.query("UPDATE delivery_rules SET fee_cents=fee_cents-100 WHERE slot='Noche'");
  const carrera=await Promise.allSettled([confirmOrder(pool,a),confirmOrder(pool,b)]);
  assert.equal(carrera.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(carrera.find(x=>x.status==="rejected").reason.code,"SIN_CUPO");
  const ok=carrera.find(x=>x.status==="fulfilled").value;
  await actuar(ok.reference,"rechazado","Operador no disponible");
  const retry=await preparar(entrega);
  await pool.query("UPDATE carts SET delivery_quote=jsonb_set(delivery_quote,'{vence}','0') WHERE revision=$1",[retry.revision]);
  await assert.rejects(confirmOrder(pool,retry),{code:"COTIZACION_VENCIDA"});
});
test("002 AC-03, AC-04 · sesión propia, preparación, aislamiento, entrega y comisión histórica del marketplace",async()=>{
  const token=await autenticarOperador(pool,"operador.local","AliadoLocal-002!");
  assert.equal((await sesionOperador(pool,token)).id,operador);
  await assert.rejects(autenticarOperador(pool,"dueno.a","SoloLocal-001!"),{status:401});
  await salirOperador(pool,token);
  await assert.rejects(sesionOperador(pool,token),{status:401});
  const a=await confirmOrder(pool,await preparar(seleccionar(ensayoHoy())));
  const ref=a.reference,dueno=personal("A1");
  const listar=async()=>(await viajesOperador(pool,operador)).viajes.find(x=>x.referencia===ref);
  assert.equal((await listar()).contacto,null);
  assert.equal((await viajesOperador(pool,"otro-aliado")).viajes.length,0);
  await assert.rejects(actuarOperador(pool,"otro-aliado",ref,{estado:"aceptado",intento:randomUUID()}),{status:404});
  const intento={estado:"aceptado",intento:randomUUID()};
  await Promise.all([actuarOperador(pool,operador,ref,intento),actuarOperador(pool,operador,ref,intento)]);
  assert.equal((await listar()).direccion,"Calle de ensayo 12");
  await assert.rejects(actuarOperador(pool,operador,ref,{...intento,estado:"retirado"}),{code:"INTENTO_DISTINTO"});
  await assert.rejects(actuar(ref,"retirado"),{code:"FALTA_PREPARAR"});
  for(const estado of ["confirmado","en preparación","listo"])await aplicarEstado(dueno,ref,{estado});
  await assert.rejects(aplicarEstado(dueno,ref,{estado:"recogido",cobroConfirmado:true}),{status:409});
  await actuar(ref,"retirado");
  await assert.rejects(aplicarEstado(dueno,ref,{estado:"cancelado",motivo:"Después del retiro"}),{status:409});
  await actuar(ref,"entregado");
  const p=await trackOrder(pool,a.trackingToken);
  assert.equal(p.status,"entregado");
  assert.equal(p.entrega.estado,"entregado");
  assert.equal((await listar()).contacto,null);
  await assert.rejects(trackOrder(pool,ref),{status:404});
  const v=(await pool.query("SELECT productos_centimos,envio_centimos,operador_centimos,comision_centimos FROM entregas_para_liquidar WHERE referencia=$1",[ref])).rows[0];
  assert.deepEqual(v,{productos_centimos:"4000",envio_centimos:"900",operador_centimos:"800",comision_centimos:"160"});
  assert.equal((await resumen(dueno)).pagadoLocalCentimos,0);
  const { rows: [fecha] } = await pool.query("SELECT to_char(entregado_en AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS dia FROM entregas_para_liquidar WHERE referencia=$1", [ref]);
  const operacion = await corte(pool,fecha.dia,fecha.dia);
  assert.equal(operacion.actividad.entregas,1);
  assert.equal(operacion.actividad.servicioDelOperadorCentimos,800);
  assert.equal(operacion.seguimientoComercial.actividadPorSemana[0].comerciosActivos,1);
  assert.deepEqual(operacion.devengoDelPeriodo,{comisionesCentimos:160,retencionEnviosCentimos:100});
  assert.equal(operacion.cajaPlataforma.ingresosRegistradosCentimos,0);
  await registrar(pool,{fecha:fecha.dia,referencia:'DESPACHO-'+ref,concepto:'despacho_cobrado',centimos:100,comercio:'A',detalle:'Retención ficticia rendida por el aliado'});
  assert.equal((await corte(pool,fecha.dia,fecha.dia)).cajaPlataforma.ingresosRegistradosCentimos,100);
});
test("002 AC-03, AC-04 · rechazo del comercio libera el cupo; incidencia posterior al retiro lo conserva",async()=>{
  await pool.query(`INSERT INTO delivery_rules(carrier_id,zone,slot,starts_at,cutoff,capacity,fee_cents,carrier_cents)
    VALUES('aliado-demo','Centro','Turno de incidencia','00:00','24:00',1,900,800)`);
  const option=(await opcionesEntrega(pool,"A1")).opciones.find(x=>x.franja==="Turno de incidencia"),entrega=seleccionar(option);
  const a=await confirmOrder(pool,await preparar(entrega,"A1",true));
  await aplicarEstado(personal("A1"),a.reference,{estado:"rechazado",motivo:"Cerrado"});
  assert.equal((await trackOrder(pool,a.trackingToken)).entrega.estado,"cancelado");
  const b=await confirmOrder(pool,await preparar(entrega,"A1",true));
  await actuar(b.reference,"aceptado");
  for(const estado of ["confirmado","en preparación","listo"])await aplicarEstado(personal("A1"),b.reference,{estado});
  await actuar(b.reference,"retirado");
  await actuar(b.reference,"incidencia","No hubo recepción en el domicilio");
  const idx=(await opcionesEntrega(pool,"B1")).opciones.find(x=>x.fecha===option.fecha && x.franja===option.franja);
  assert.equal(idx.disponibles,0);
  assert.equal((await trackOrder(pool,b.trackingToken)).status,"cancelado");
  assert.equal((await pool.query("SELECT 1 FROM entregas_para_liquidar WHERE referencia=ANY($1::text[])",[[a.reference,b.reference]])).rowCount,0);
});
test("002 AC-04 · el pedido directo conserva comisión cero incluso después de entregar y reintentar",async()=>{
  const opcion=ensayoHoy();
  const solicitud=await preparar(seleccionar(opcion),"A1",true);
  const pedido=await confirmOrder(pool,solicitud);
  for(const estado of ["confirmado","en preparación","listo"])await aplicarEstado(personal("A1"),pedido.reference,{estado});
  await actuar(pedido.reference,"aceptado");
  await actuar(pedido.reference,"retirado");
  const accion={estado:"entregado",intento:randomUUID()};
  await actuarOperador(pool,operador,pedido.reference,accion);
  await actuarOperador(pool,operador,pedido.reference,accion);
  const recuperado=await confirmOrder(pool,solicitud);
  assert.equal(recuperado.reference,pedido.reference);
  assert.equal(recuperado.totalCents,4900);
  const {rows}=await pool.query("SELECT origen,comision_centimos FROM entregas_para_liquidar WHERE referencia=$1",[pedido.reference]);
  assert.deepEqual(rows,[{origen:"directo",comision_centimos:"0"}]);
});
test("002 AC-06 · aceptar mañana conserva la reserva; el retiro respeta su hora y la entrega se contabiliza en el día efectivo",async()=>{
  const reserva=almuerzos().at(-1);
  assert.equal(reserva.inicio,"11:00");
  assert.equal(reserva.fin,"14:00");
  assert.ok(reserva.fecha>ensayoHoy().fecha);
  assert.equal(ensayoHoy().inicio,"00:00");
  assert.equal(ensayoHoy().fin,"24:00");
  const request=await preparar(seleccionar(reserva));
  const order=await confirmOrder(pool,request);
  const ref=order.reference;
  await actuar(ref,"aceptado");
  for(const estado of ["confirmado","en preparación","listo"])await aplicarEstado(personal("A1"),ref,{estado});
  assert.equal((await viajesOperador(pool,operador)).viajes.find(x=>x.referencia===ref).puedeRetirarAhora,false);
  await assert.rejects(actuar(ref,"retirado"),{code:"FRANJA_FUTURA"});
  assert.equal((await trackOrder(pool,order.trackingToken)).entrega.estado,"aceptado");
  // Solo en la base efímera: trasladar la reserva al límite del día de hoy para probar su hora de apertura.
  const orderId=(await pool.query("SELECT id FROM orders WHERE reference=$1",[ref])).rows[0].id;
  await pool.query(`UPDATE delivery_trips SET service_date=(now() AT TIME ZONE 'America/Lima')::date,
    slot_start='23:59:59.999999' WHERE order_id=$1`,[orderId]);
  await assert.rejects(actuar(ref,"retirado"),{code:"FRANJA_FUTURA"});
  await pool.query("UPDATE delivery_trips SET slot_start='00:00' WHERE order_id=$1",[orderId]);
  await actuar(ref,"retirado");
  // Representar un retiro previo a medianoche y registrar la entrega real de esta prueba en el día vigente.
  await pool.query(`UPDATE delivery_trips SET service_date=service_date-1,
    picked_up_at=(service_date-1+time '23:59') AT TIME ZONE 'America/Lima' WHERE order_id=$1`,[orderId]);
  await actuar(ref,"entregado");
  const {rows:[linea]}=await pool.query(`SELECT (v.entregado_en AT TIME ZONE 'America/Lima')::date > t.service_date AS tardo,
    (v.entregado_en AT TIME ZONE 'America/Lima')::date=(now() AT TIME ZONE 'America/Lima')::date AS hoy
    FROM entregas_para_liquidar v JOIN orders o ON o.reference=v.referencia JOIN delivery_trips t ON t.order_id=o.id
    WHERE v.referencia=$1`,[ref]);
  assert.deepEqual(linea,{tardo:true,hoy:true});
});
