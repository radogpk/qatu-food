import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { after, before, test } from 'node:test';
import { NextRequest } from 'next/server.js';
import { demoMerchants, importMerchants } from '../../scripts/db.mjs';
import { confirmOrder, openCart, reviewCart, trackOrder } from '../../src/compra-servidor/compras.ts';
import { baseTemporal } from './base-temporal.mjs';

const resolver = registerHooks({ resolve(ruta, contexto, siguiente) {
  if (ruta === 'next/server') return siguiente('next/server.js', contexto);
  if (ruta.startsWith('.') && !/\.[a-z]+$/i.test(ruta)) return siguiente(ruta + '.ts', contexto);
  return siguiente(ruta, contexto);
} });
const { obtenerComercio } = await import('../../src/catalogo/catalogo.ts');
const { autenticar } = await import('../../src/gestion/sesion.ts');
const { getPool } = await import('../../src/lib/db.ts');
const gestion = await import('../../src/app/api/v1/gestion/[...ruta]/route.ts');
resolver.deregister();

let base, dueno, encargado, cocina, pizzeria;
before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  [dueno, encargado, cocina, pizzeria] = await Promise.all(['dueno.a','encargado.a','cocina.a','dueno.b']
    .map(login => autenticar(login,'SoloLocal-001!')));
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

async function llamar(metodo, ruta, sesion, datos) {
  const url = new URL(ruta, 'http://localhost/api/v1/gestion/');
  const headers = new Headers();
  if (sesion) headers.set('cookie', 'ayp_gestion=' + sesion);
  if (datos) headers.set('content-type', 'application/json');
  const req = new NextRequest(url, { method:metodo, headers, body:datos && JSON.stringify(datos) });
  const respuesta = await gestion[metodo](req, { params:Promise.resolve({ ruta:ruta.split('?')[0].split('/') }) });
  return { codigo:respuesta.status, datos:await respuesta.json() };
}
function ficha(nombre) {
  return { nombre, precioCentimos:1900, disponible:true, imagen:null, intento:randomUUID() };
}

test('006 · migración de una carta existente conserva identificadores y reúne solo sus fotos locales', async () => {
  const db = await base.pool.connect();
  const sql = nombre => readFile(new URL('../../db/migrations/' + nombre, import.meta.url),'utf8');
  try {
    await db.query('BEGIN');
    await db.query('CREATE SCHEMA carta_anterior');
    await db.query('SET LOCAL search_path TO carta_anterior, pg_catalog');
    await db.query(await sql('001-recojo.sql'));
    await db.query(await sql('003-presentacion.sql'));
    await db.query(`INSERT INTO merchants(id,name,slug,domain,design,plan,rate_bps,cover_image)
      VALUES('C','Local de ensayo','c','c.test','c-v1','Negocio',400,'/imagenes/portada.jpg');
      INSERT INTO branches(id,merchant_id,name,address) VALUES('C1','C','Centro','Calle ficticia');
      INSERT INTO products(id,branch_id,name,price_cents,available,image)
      VALUES('anterior','C1','Plato original',1900,false,'/imagenes/plato.png'),
            ('externo','C1','Foto antigua',900,true,'https://ejemplo.invalid/imagen.jpg')`);
    await db.query(await sql('010-carta-gestion.sql'));
    assert.deepEqual((await db.query('SELECT path FROM branch_menu_images ORDER BY path')).rows,
      [{path:'/imagenes/plato.png'},{path:'/imagenes/portada.jpg'}]);
    assert.deepEqual((await db.query("SELECT id,name,available,archived,version FROM products WHERE id='anterior'")).rows,
      [{id:'anterior',name:'Plato original',available:false,archived:false,version:1}]);
  } finally {
    await db.query('ROLLBACK');
    db.release();
  }
});

test('006 · altas simultáneas e intento recuperado conservan el plato y las ediciones posteriores', async () => {
  const campos = ficha('Puca picante');
  const [uno, dos] = await Promise.all([llamar('POST','productos',encargado,campos), llamar('POST','productos',dueno,campos)]);
  assert.equal(uno.codigo, 200);
  assert.deepEqual(dos, uno);
  const { id, version } = uno.datos;
  assert.equal(version, 1);
  assert.equal((await llamar('POST','productos',dueno,{...campos,precioCentimos:900})).codigo,409);
  const concurrencia = await Promise.all([
    llamar('PATCH','productos/'+id,dueno,{nombre:'Puca especial',versionEsperada:version}),
    llamar('PATCH','productos/'+id,encargado,{precioCentimos:2100,versionEsperada:version}),
  ]);
  assert.deepEqual(concurrencia.map(x=>x.codigo).sort(),[200,409]);
  const vigente = concurrencia.find(x=>x.codigo===200);
  assert.equal(vigente.datos.version, 2);
  assert.deepEqual(await llamar('POST','productos',encargado,campos), vigente);
  assert.equal((await llamar('GET','productos',dueno)).datos.filter(p=>p.id===id).length,1);
  const otraSede = await llamar('POST','productos',pizzeria,campos);
  assert.equal(otraSede.codigo,200);
  assert.notEqual(otraSede.datos.id,id);
});

test('006 · biblioteca importada y subidas del comercio, aislamiento de sesión y validación de precio e imágenes', async () => {
  const creada = await base.pool.query(
    "INSERT INTO imagenes_carta(comercio,nombre,huella,contenido) VALUES('A','Foto propia','foto-de-ensayo',$1) RETURNING id",
    [Buffer.from('foto ficticia')]);
  const propia = '/media/carta/' + creada.rows[0].id;
  const lista = await llamar('GET','imagenes',dueno);
  assert.equal(lista.codigo,200);
  assert.ok(lista.datos.some(x=>x.ruta==='/imagenes/papas.jpg'));
  assert.ok(lista.datos.some(x=>x.nombre==='Foto propia' && x.ruta===propia));
  assert.ok(!(await llamar('GET','imagenes',pizzeria)).datos.some(x=>x.ruta===propia));
  assert.equal((await llamar('GET','imagenes',cocina)).codigo,403);
  assert.equal((await llamar('GET','productos',null)).codigo,401);
  const a = await llamar('POST','productos',encargado,{...ficha('Papas de prueba'),imagen:propia});
  assert.equal(a.codigo,200);
  assert.equal(a.datos.imagen,propia);
  const editar = datos=>llamar('PATCH','productos/'+a.datos.id,encargado,datos);
  assert.equal((await editar({imagen:'/imagenes/papas.jpg'})).datos.imagen,'/imagenes/papas.jpg');
  assert.equal((await editar({imagen:null})).datos.imagen,null);
  for (const imagen of ['/imagenes/pizza.jpg','https://ejemplo.invalid/foto.jpg','/imagenes/subida-desconocida.jpg']) {
    assert.equal((await editar({imagen})).codigo,400);
  }
  assert.equal((await llamar('PATCH','productos/B-P01',pizzeria,{imagen:propia})).codigo,400);
  assert.equal((await llamar('PATCH','productos/'+a.datos.id,pizzeria,{archivado:true})).codigo,404);
  assert.equal((await llamar('POST','productos',cocina,ficha('Inválido'))).codigo,403);
  assert.equal((await llamar('GET','productos?sede=B1',dueno)).codigo,403);
  assert.equal((await llamar('POST','productos',dueno,{...ficha('Inválido'),precioCentimos:-1})).codigo,400);
  assert.equal((await editar({versionEsperada:1})).codigo,400);
  assert.equal((await editar({disponible:null})).codigo,400);
});

test('006 · archivo reversible en cartas, carritos y pedidos históricos sin perder el nombre o el precio anterior', async () => {
  const alta = await llamar('POST','productos',dueno,ficha('Plato ayacuchano'));
  const producto = alta.datos.id;
  const entrada = (await base.pool.query("SELECT direct_entry_token AS token FROM branches WHERE id='A1'")).rows[0];
  const items = [{productId:producto,quantity:1}];
  async function preparar() {
    const { cartToken } = await openCart(base.pool,{branchId:'A1',entryToken:entrada.token});
    const { revision } = await reviewCart(base.pool,{cartToken,items});
    return { cartToken, revision, intento:randomUUID(), nombre:'Cliente de prueba', contacto:'000000000' };
  }
  const anterior = await preparar(), abierto = await preparar();
  const pedido = await confirmOrder(base.pool,anterior);
  assert.equal((await llamar('PATCH','productos/'+producto,encargado,{nombre:'Plato de temporada',precioCentimos:2400})).codigo,200);
  assert.equal((await llamar('PATCH','productos/'+producto,encargado,{archivado:true})).datos.archivado,true);
  const carta = await obtenerComercio('polleria','A1');
  assert.ok(!carta.productos.some(p=>p.id===producto));
  assert.ok((await llamar('GET','productos',dueno)).datos.find(p=>p.id===producto).archivado);
  for (const operar of [() => reviewCart(base.pool,{cartToken:abierto.cartToken,items}),() => confirmOrder(base.pool,abierto)]) {
    await assert.rejects(operar, e=>e.code==='AGOTADO' && e.status===409 && e.detail.productId===producto);
  }
  assert.equal((await confirmOrder(base.pool,anterior)).reference,pedido.reference);
  const existente = await trackOrder(base.pool,pedido.trackingToken);
  assert.equal(existente.items[0].name,'Plato ayacuchano');
  assert.equal(existente.totalCents,1900);
  await llamar('PATCH','productos/'+producto,dueno,{disponible:false,archivado:false});
  const reaparece = (await obtenerComercio('polleria','A1')).productos.find(p=>p.id===producto);
  assert.equal(reaparece.name,'Plato de temporada');
  assert.equal(reaparece.available,false);
  await llamar('PATCH','productos/'+producto,dueno,{disponible:true});
  await assert.rejects(()=>confirmOrder(base.pool,abierto),{code:'PRECIO_CAMBIO'});
  const vigente = await reviewCart(base.pool,{cartToken:abierto.cartToken,items});
  const nuevo = await confirmOrder(base.pool,{...abierto,revision:vigente.revision});
  assert.equal(nuevo.totalCents,2400);
  assert.equal((await trackOrder(base.pool,nuevo.trackingToken)).items[0].name,'Plato de temporada');
});
