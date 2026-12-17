import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (base.hostname !== '127.0.0.1' || !base.port || base.port === '3000') {
  throw new Error('Se requiere un servidor temporal de prueba en loopback.');
}
async function peticion(ruta, cuerpo) {
  const response = await fetch(new URL(ruta,base),{
    method:cuerpo ? 'POST' : 'GET', redirect:'manual', headers:{Accept:'application/json','Content-Type':'application/json'},
    body:cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = await response.json();
  assert.equal(response.ok,true, ruta + ' ' + JSON.stringify(datos));
  return datos;
}
test('Contrato del cliente móvil, entrada directa y vitrina, reintento y seguimiento privado', async () => {
  const { comercios } = await peticion('/api/v1/comercios');
  assert.ok(comercios.some(c => c.slug === 'polleria' && c.branchId === 'A1'));
  const catalogo = await peticion('/api/v1/comercios/polleria?sede=A1');
  assert.equal(catalogo.productos.find(p=>p.id==='A-P01').priceCents,4000);
  const referencias = [];
  for (const directo of [true,false]) {
    const entrada = await peticion((directo?'/r/polleria':'/api/v1/comercios/polleria/entrada')+'?sede=A1');
    assert.equal(entrada.branchId,'A1');
    const { cartToken,origin } = await peticion('/api/v1/carritos',{branchId:entrada.branchId,entryToken:entrada.entryToken});
    assert.equal(origin,directo?'directo':'marketplace');
    const cotizado = await peticion('/api/v1/carritos/revisar',{cartToken,items:[{productId:'A-P01',quantity:1}]});
    const continuado = await peticion('/api/v1/carritos/'+cartToken);
    assert.equal(continuado.revision,cotizado.revision);
    assert.equal(continuado.origin,origin);
    const cuerpo = {cartToken,revision:cotizado.revision,intento:randomUUID(),nombre:'Compradora de ensayo',contacto:'dato ficticio'};
    const pedido = await peticion('/api/v1/pedidos',cuerpo);
    const repetido = await peticion('/api/v1/pedidos',cuerpo);
    assert.deepEqual(repetido,pedido);
    const seguimiento = await peticion('/api/v1/seguimiento/'+pedido.trackingToken);
    assert.equal(seguimiento.totalCents,4000);
    assert.equal(seguimiento.status,'recibido');
    assert.equal(seguimiento.reference,pedido.reference);
    referencias.push(pedido.reference);
  }
  assert.notEqual(referencias[0],referencias[1]);
});

test('la misma compra directa permite quitar un plato retirado después de revisar', async () => {
  const sesion = await fetch(new URL('/api/v1/gestion/sesion',base), { method:'POST',
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({login:'dueno.a',password:'SoloLocal-001!'}) });
  assert.ok(sesion.ok);
  const cookie = sesion.headers.get('set-cookie').split(';')[0];
  const modificar = async archivado => {
    const resultado = await fetch(new URL('/api/v1/gestion/productos/A-P01',base), {method:'PATCH',
      headers:{'Content-Type':'application/json',cookie},body:JSON.stringify({archivado})});
    assert.ok(resultado.ok);
    assert.equal((await resultado.json()).archivado,archivado);
  };
  const entrada = await peticion('/r/polleria?sede=A1');
  const { cartToken,origin } = await peticion('/api/v1/carritos',entrada);
  assert.equal(origin,'directo');
  const seleccion = [{productId:'A-P01',quantity:1},{productId:'A-P02',quantity:1}];
  const anterior = await peticion('/api/v1/carritos/revisar',{cartToken,items:seleccion});
  const otro = await peticion('/api/v1/carritos',entrada);
  const revisado = await peticion('/api/v1/carritos/revisar',{cartToken:otro.cartToken,items:[seleccion[0]]});
  const intentoPrevio = {cartToken:otro.cartToken,revision:revisado.revision,intento:randomUUID(),
    nombre:'Ensayo de reintento',contacto:'contacto ficticio'};
  const aceptado = await peticion('/api/v1/pedidos',intentoPrevio);
  await modificar(true);
  try {
    const recuperado = await peticion('/api/v1/pedidos',intentoPrevio);
    assert.equal(recuperado.reference,aceptado.reference);
    assert.equal(recuperado.totalCents,4000);
    const datos = {cartToken, revision:anterior.revision, intento:randomUUID(), nombre:'Ensayo de carta', contacto:'contacto ficticio'};
    const rechazo = await fetch(new URL('/api/v1/pedidos',base),{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(datos)});
    assert.equal(rechazo.status,409);
    const error = await rechazo.json();
    assert.equal(error.code,'AGOTADO');
    assert.equal(error.productId,'A-P01');
    const vigentes = (await peticion('/api/v1/comercios/polleria?sede=A1')).productos;
    assert.ok(!vigentes.some(p=>p.id==='A-P01'));
    const anteriorPersistido = await peticion('/api/v1/carritos/'+cartToken);
    assert.equal(anteriorPersistido.items.find(p=>p.productId==='A-P01').name,'Combo familiar');
    const limpio = await peticion('/api/v1/carritos/revisar',{cartToken,items:[seleccion[1]]});
    assert.equal(limpio.totalCents,800);
    const definitivo = {...datos, revision:limpio.revision,intento:randomUUID()};
    const pedido = await peticion('/api/v1/pedidos',definitivo);
    const repetido = await peticion('/api/v1/pedidos',definitivo);
    assert.equal(repetido.reference,pedido.reference);
    const seguimiento = await peticion('/api/v1/seguimiento/'+pedido.trackingToken);
    assert.equal(seguimiento.totalCents,800);
    assert.deepEqual(seguimiento.items.map(p=>p.productId),['A-P02']);
  } finally {
    await modificar(false);
  }
});
