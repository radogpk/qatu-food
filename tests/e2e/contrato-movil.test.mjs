import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!['localhost', '127.0.0.1'].includes(base.hostname) || base.port === '3000') {
  throw new Error('Usa el servidor aislado creado por tests/e2e/ejecutar.mjs.');
}

async function enviar(ruta, datos) {
  const respuesta = await fetch(new URL(ruta, base), { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) });
  assert.ok(respuesta.ok, ruta + ' devolvió ' + respuesta.status);
  return respuesta.json();
}

test('el cliente móvil recibe el origen de la ruta, conserva su carrito y recupera el pedido', async () => {
  for (const [entrada, origen] of [['/r/polleria?sede=A1', 'directo'], ['/api/v1/comercios/polleria/entrada?sede=A1', 'marketplace']]) {
    const credencial = await fetch(new URL(entrada, base), { headers: { Accept: 'application/json' } });
    assert.equal(credencial.status, 200);
    const cart = await enviar('/api/v1/carritos', await credencial.json());
    assert.equal(cart.origin, origen);
    const items = [{ productId: 'A-P01', quantity: 1 }];
    const revision = await enviar('/api/v1/carritos/revisar', { cartToken: cart.cartToken, items });
    assert.equal(revision.totalCents, 4000);
    const resume = await (await fetch(new URL('/api/v1/carritos/' + cart.cartToken, base))).json();
    assert.equal(resume.origin, origen);
    assert.deepEqual(resume.items, revision.items);
    const intento = { cartToken: cart.cartToken, revision: revision.revision, intento: randomUUID(), nombre: 'Ensayo móvil', contacto: '000000000' };
    const pedido = await enviar('/api/v1/pedidos', intento);
    const repetido = await enviar('/api/v1/pedidos', intento);
    assert.equal(repetido.reference, pedido.reference);
    const detalle = await (await fetch(new URL('/api/v1/seguimiento/' + pedido.trackingToken, base))).json();
    assert.equal(detalle.reference, pedido.reference);
    assert.equal(detalle.totalCents, 4000);
    assert.equal(detalle.status, 'recibido');
  }
  const ajena = await fetch(new URL('/r/polleria?sede=B1', base), { headers: { Accept: 'application/json' } });
  assert.equal(ajena.status, 404);
});

test('el contrato de delivery de Flutter permite revisar, continuar y recuperar una contraentrega', async () => {
  const opciones = await (await fetch(new URL('/api/v1/despacho/opciones?sede=A1', base))).json();
  const opcion = opciones.opciones.find(fila => fila.zona === 'Centro' && fila.franja === 'Almuerzo' && fila.disponibles >= 2);
  assert.ok(opcion, 'La sede de ensayo debe ofrecer dos cupos para comparar los canales.');
  const destino = { zona: opcion.zona, fecha: opcion.fecha, franja: opcion.franja, direccion: 'Calle de ensayo 123' };
  for (const [entrada, origen] of [['/r/polleria?sede=A1', 'directo'], ['/api/v1/comercios/polleria/entrada?sede=A1', 'marketplace']]) {
    const credencial = await fetch(new URL(entrada, base), { headers: { Accept: 'application/json' } });
    const carrito = await enviar('/api/v1/carritos', await credencial.json());
    const { cartToken } = carrito;
    assert.equal(carrito.origin, origen);
    const revision = await enviar('/api/v1/carritos/revisar', {
      cartToken, items: [{ productId: 'A-P01', quantity: 1 }], entrega: destino, medioPago: 'yape',
    });
    assert.equal(revision.medioPago, 'yape');
    assert.equal(revision.vueltoCentimos, null);
    assert.equal(revision.modo, 'delivery');
    assert.equal(revision.productosCentimos, 4000);
    assert.equal(revision.envioCentimos, opcion.envioCentimos);
    assert.equal(revision.totalCents, 4000 + opcion.envioCentimos);
    assert.equal(revision.entrega.direccion, destino.direccion);
    const recuperado = await (await fetch(new URL('/api/v1/carritos/' + cartToken, base))).json();
    assert.equal(recuperado.origin, origen);
    assert.equal(recuperado.medioPago, 'yape');
    assert.equal(recuperado.revision, revision.revision);
    assert.equal(recuperado.entrega.direccion, destino.direccion);
    assert.equal(recuperado.totalCents, revision.totalCents);
    const cuerpo = { cartToken, revision: revision.revision, intento: randomUUID(), nombre: 'Compradora de ensayo', contacto: '000000000' };
    const uno = await enviar('/api/v1/pedidos', cuerpo);
    const dos = await enviar('/api/v1/pedidos', cuerpo);
    assert.equal(uno.reference, dos.reference);
    assert.equal(uno.modo, 'delivery');
    assert.equal(uno.medioPago, 'yape');
    const seg = await (await fetch(new URL('/api/v1/seguimiento/' + uno.trackingToken, base))).json();
    assert.equal(seg.totalCents, revision.totalCents);
    assert.equal(seg.medioPago, 'yape');
    assert.equal(seg.entrega.direccion, destino.direccion);
    assert.ok(seg.entrega.estado);
  }
});
