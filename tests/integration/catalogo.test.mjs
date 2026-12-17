import assert from 'node:assert/strict';
import test from 'node:test';

const base = new URL(process.env.QATU_PRUEBAS_URL ?? 'http://127.0.0.1:3000');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) {
  throw new Error('Las pruebas se ejecutan contra la instalación local.');
}

test('la vitrina y la carta pública ofrecen los productos de cada sede en céntimos', async () => {
  const lista = await fetch(new URL('/api/v1/comercios', base));
  assert.equal(lista.status, 200);
  const { comercios } = await lista.json();
  for (const [slug, sede, codigo] of [['polleria', 'A1', 'A-P01'], ['pizzeria', 'B1', 'B-P01']]) {
    assert.ok(comercios.some((local) => local.slug === slug && local.branchId === sede));
    const respuesta = await fetch(new URL('/api/v1/comercios/' + slug, base));
    assert.equal(respuesta.status, 200);
    const { comercio, productos } = await respuesta.json();
    assert.equal(comercio.branchId, sede);
    assert.ok(productos.some((item) => item.id === codigo && Number.isInteger(item.priceCents)));
    assert.ok(productos.every((item) => item.id.startsWith(codigo.slice(0, 2))));
  }
  const ausente = await fetch(new URL('/api/v1/comercios/tienda-inexistente-de-ensayo', base));
  assert.equal(ausente.status, 404);
});
