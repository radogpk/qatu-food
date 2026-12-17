import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseTemporal } from './base-temporal.mjs';
import { importMerchants } from '../../scripts/db.mjs';

test('otra marca puede publicar su diseño, su categoría y sus fotos desde su ficha', async () => {
  const entorno = await baseTemporal();
  const client = await entorno.pool.connect();
  try {
    const local = { id: 'C', name: 'Café de ensayo', slug: 'cafe', domain: 'cafe.test', design: 'carta-v1',
      category: 'Cafetería', coverImage: '/imagenes/cafe.jpg', plan: 'Negocio', rateBps: 400,
      branch: { id: 'C1', name: 'Principal', address: 'Calle Ficticia 3' }, staff: [],
      products: [{id: 'C-P01', name: 'Café', priceCents: 950, available: true, image: '/imagenes/taza.jpg'}] };
    const personal = { id: 'C-D', login: 'cafe.ensayo', role: 'dueno', passwordEnv: 'AYP_CLAVE_QA_CAFE' };
    local.staff = [personal];
    await assert.rejects(importMerchants(client, [local], false), /contraseña/i);
    process.env.AYP_CLAVE_QA_CAFE = 'Ensayo-Solo-Cafe-187!';
    await importMerchants(client, [local], false);
    delete process.env.AYP_CLAVE_QA_CAFE;
    await importMerchants(client, [local], true);
    const datos = await client.query('SELECT category, cover_image FROM merchants WHERE id=$1', ['C']);
    assert.deepEqual(datos.rows[0], {category: 'Cafetería', cover_image: '/imagenes/cafe.jpg'});
    assert.equal((await client.query('SELECT image FROM products WHERE id=$1', ['C-P01'])).rows[0].image, '/imagenes/taza.jpg');
  } finally { client.release(); await entorno.close(); }
});
