// 027 · Busca candidatas de fotos libres para la demostración en Openverse (API pública de imágenes con licencia abierta).
// Solo envía el término de búsqueda. Guarda la lista y miniaturas en .ayp-local/fotos-027/ para revisarlas a mano
// (sin personas reconocibles ni marcas) antes de descargar las elegidas con scripts/fotos-demo-descargar.mjs.
// Uso: node scripts/fotos-demo-buscar.mjs [clave ...]
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const BUSQUEDAS = {
  aceite: 'cooking oil bottle kitchen', agua: 'glass of water', 'alcohol-gel': 'soap dispenser', anticucho: 'anticuchos', arena: 'cat litter box',
  arroz: 'uncooked white rice', azucar: 'sugar cubes', bowl: 'quinoa bowl', cafe: 'cup of coffee', caldo: 'chicken soup bowl', cerveza: 'glass of beer',
  ceviche: 'ceviche', chaufa: 'fried rice', chicharron: 'chicharron peru', chocolate: 'hot chocolate cup', combo: 'roast chicken fries', 'comida-gato': 'cat food bowl',
  correa: 'dog leash', croquetas: 'dog food kibble', curitas: 'first aid kit', detergente: 'laundry basket', empanada: 'empanadas',
  ensalada: 'fresh salad bowl', fideos: 'dry pasta spaghetti', frutas: 'fruit bowl', galletas: 'cookies plate', gaseosa: 'soda glass ice',
  hamburguesa: 'hamburger', helado: 'ice cream cone', hueso: 'dog chew bone', huevos: 'eggs carton', jarabe: 'cough syrup spoon', jugo: 'orange juice glass',
  leche: 'glass of milk', mazamorra: 'mazamorra morada', pan: 'bread rolls bakery', papa: 'potatoes', papas: 'french fries', papel: 'toilet paper rolls',
  parrilla: 'grilled meat barbecue', pastilla: 'pills tablets', pisco: 'pisco sour', pizza: 'pizza', 'pollo-entero': 'roast chicken whole', pollo: 'rotisserie chicken',
  'puca-picante': 'stew with rice', qapchi: 'cheese dip potatoes', queso: 'cheese wheel', ron: 'rum glass', salchipapa: 'sausage fries',
  sandwich: 'sandwich', snack: 'potato chips bowl', tallarin: 'spaghetti tomato sauce', tamal: 'tamale', 'torta-entera': 'chocolate cake whole',
  torta: 'slice of cake', verduras: 'fresh vegetables', vino: 'red wine glass', vitamina: 'vitamin capsules', wantan: 'wonton soup', wawa: 'sweet bread rolls',
  yogur: 'yogurt bowl',
};

const salida = join('.ayp-local', 'fotos-027');
mkdirSync(join(salida, 'miniaturas'), { recursive: true });
const archivoLista = join(salida, 'candidatas.json');
const lista = existsSync(archivoLista) ? JSON.parse(readFileSync(archivoLista, 'utf8')) : {};
const claves = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(BUSQUEDAS);
const esperar = ms => new Promise(r => setTimeout(r, ms));

for (const clave of claves) {
  if (lista[clave]?.length && !process.argv.slice(2).length) continue;
  const q = new URLSearchParams({ q: BUSQUEDAS[clave], license: 'cc0,pdm,by,by-sa', license_type: 'commercial', page_size: '20', mature: 'false' });
  const r = await fetch(`https://api.openverse.org/v1/images/?${q}`, { headers: { 'User-Agent': 'qatu-food-demo/0.1 (uso local)' } });
  if (!r.ok) { console.log(clave, 'HTTP', r.status); await esperar(4000); continue; }
  const datos = await r.json();
  const buenas = datos.results
    .filter(x => (x.width ?? 0) >= 600 && (x.height ?? 0) >= 400 && /^https:\/\//.test(x.url) && !x.mature)
    .sort((a, b) => ({ cc0: 0, pdm: 0, by: 1, 'by-sa': 2 }[a.license] - { cc0: 0, pdm: 0, by: 1, 'by-sa': 2 }[b.license]) || b.width - a.width)
    .slice(0, 6)
    .map(x => ({ id: x.id, titulo: x.title, autor: x.creator, autorUrl: x.creator_url, licencia: x.license, version: x.license_version,
      licenciaUrl: x.license_url, pagina: x.foreign_landing_url, url: x.url, fuente: x.source, ancho: x.width, alto: x.height, miniatura: x.thumbnail }));
  lista[clave] = buenas;
  for (const [i, c] of buenas.entries()) {
    const m = await fetch(c.miniatura, { headers: { 'User-Agent': 'qatu-food-demo/0.1 (uso local)' } });
    if (m.ok && /^image\//.test(m.headers.get('content-type') ?? '')) writeFileSync(join(salida, 'miniaturas', `${clave}-${i}.jpg`), Buffer.from(await m.arrayBuffer()));
  }
  console.log(clave, buenas.length);
  writeFileSync(archivoLista, JSON.stringify(lista, null, 2));
  await esperar(1200);
}
