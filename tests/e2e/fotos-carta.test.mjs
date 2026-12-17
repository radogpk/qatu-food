import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!['127.0.0.1','localhost'].includes(base.hostname) || base.port === '3000') throw new Error('Usar la base de ensayo aislada.');
const url = ruta => new URL(ruta, base);

async function sesion(login) {
  const respuesta = await fetch(url('/api/v1/gestion/sesion'), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ login, password: 'SoloLocal-001!' }),
  });
  assert.equal(respuesta.status, 200);
  return respuesta.headers.getSetCookie()[0].split(';')[0];
}

function subir(cookie, archivo, tipo = 'image/jpeg', nombre = 'Plato de ensayo') {
  const datos = new FormData();
  datos.set('nombre', nombre);
  datos.set('archivo', new Blob([archivo], {type: tipo}), 'foto');
  return fetch(url('/api/v1/gestion/fotos'), { method: 'POST', headers: cookie ? { cookie } : {}, body: datos });
}

function editar(cookie, producto, datos) {
  return fetch(url('/api/v1/gestion/productos/' + producto), {
    method:'PATCH', headers:{ cookie, 'content-type':'application/json' }, body:JSON.stringify(datos),
  });
}

test('la foto privada se publica con el plato y la misma carga concurrente conserva una imagen por comercio', async () => {
  const [dueno, encargado, cocina, ajeno] = await Promise.all(['dueno.a','encargado.a','cocina.a','dueno.b'].map(sesion));
  const original = await sharp({create:{width:24,height:12,channels:3,background:'#993a21'}})
    .jpeg().withMetadata({orientation:6}).toBuffer();
  const respuestas = await Promise.all([subir(dueno,original), subir(encargado,original)]);
  for (const r of respuestas) assert.equal(r.status, 200);
  const [foto, repetida] = await Promise.all(respuestas.map(r=>r.json()));
  assert.equal(foto.ruta, repetida.ruta);
  assert.equal((await fetch(url(foto.ruta))).status,404);
  assert.equal((await fetch(url(foto.ruta),{headers:{cookie:ajeno}})).status,404);
  assert.equal((await fetch(url(foto.ruta),{headers:{cookie:cocina}})).status,404);
  const privada = await fetch(url(foto.ruta),{headers:{cookie:encargado}});
  assert.equal(privada.status,200);
  assert.equal(privada.headers.get('content-type'),'image/webp');
  const metadatos = await sharp(Buffer.from(await privada.arrayBuffer())).metadata();
  assert.deepEqual([metadatos.width,metadatos.height,metadatos.orientation,metadatos.exif], [12,24,undefined,undefined]);
  const biblioteca = await (await fetch(url('/api/v1/gestion/imagenes'),{headers:{cookie:dueno}})).json();
  assert.equal(biblioteca.filter(i=>i.ruta===foto.ruta).length,1);
  const bibliotecaB = await (await fetch(url('/api/v1/gestion/imagenes'),{headers:{cookie:ajeno}})).json();
  assert.ok(!bibliotecaB.some(i=>i.ruta===foto.ruta));
  assert.ok(!(await editar(ajeno,'B-P01',{imagen:foto.ruta})).ok);
  assert.equal((await editar(dueno,'A-P02',{imagen:foto.ruta})).status,200);
  assert.equal((await fetch(url(foto.ruta))).status,200);
  assert.equal((await editar(dueno,'A-P02',{archivado:true})).status,200);
  assert.equal((await fetch(url(foto.ruta))).status,404);
  assert.equal((await editar(dueno,'A-P02',{archivado:false})).status,200);
  assert.equal((await fetch(url(foto.ruta))).status,200);
  const copiaB = await (await subir(ajeno,original)).json();
  assert.notEqual(copiaB.ruta,foto.ruta);
});

test('la carga de fotos valida el rol, el formato real y el límite de tamaño', async () => {
  const [encargado,cocina] = await Promise.all(['encargado.a','cocina.a'].map(sesion));
  const png = await sharp({create:{width:4,height:4,channels:3,background:'#eab24d'}}).png().toBuffer();
  assert.equal((await subir(null,png)).status,401);
  assert.equal((await subir(cocina,png)).status,403);
  assert.equal((await subir(encargado,Buffer.from('Archivo de prueba'),'image/png')).status,415);
  assert.equal((await subir(encargado,png.subarray(0,10),'image/png')).status,422);
  assert.equal((await subir(encargado,Buffer.alloc(5*1024*1024+1))).status,413);
  for (const [bytes,tipo] of [[png,'image/png'],[await sharp(png).webp().toBuffer(),'image/webp']]) {
    assert.equal((await subir(encargado,bytes,tipo)).status,200);
  }
});
