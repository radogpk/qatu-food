// 027 · Descarga las fotos libres elegidas a mano (revisadas sin personas reconocibles ni marcas), las recorta y las
// convierte a WebP en public/imagenes/demo/fotos/ y escribe ATRIBUCION.md. Solo para la demostración local.
// Uso: node scripts/fotos-demo-descargar.mjs   (lee .ayp-local/fotos-027/candidatas.json, de scripts/fotos-demo-buscar.mjs)
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

// Clave del producto → índice de la candidata elegida tras revisar las hojas de contacto.
export const ELEGIDAS = {
  aceite: 0, agua: 2, anticucho: 4, arroz: 2, bowl: 2, cafe: 2, caldo: 4, cerveza: 0, ceviche: 0, chaufa: 1, chicharron: 3,
  chocolate: 4, combo: 1, 'comida-gato': 3, correa: 2, croquetas: 4, empanada: 2, ensalada: 1, fideos: 1, galletas: 1, gaseosa: 0,
  hamburguesa: 5, helado: 3, hueso: 3, huevos: 2, jarabe: 0, jugo: 5, leche: 3, mazamorra: 3, pan: 1, papa: 0, papas: 1, papel: 5,
  parrilla: 0, pastilla: 2, pisco: 3, pizza: 1, pollo: 3, 'pollo-entero': 5, 'puca-picante': 2, qapchi: 3, ron: 1, salchipapa: 3,
  sandwich: 4, snack: 2, tallarin: 5, torta: 1, 'torta-entera': 0, verduras: 4, vino: 2, vitamina: 5, wantan: 2, yogur: 3,
  // Segunda búsqueda (términos más concretos). Sin foto adecuada: arena, curitas y tamal conservan su ilustración.
  'alcohol-gel': 2, azucar: 1, detergente: 0, frutas: 2, queso: 5, wawa: 1,
};

// Portada de cada local (1200 × 675): una foto distinta de las de sus productos cuando hubo una adecuada.
export const PORTADAS = {
  "brasa-retablo": ["pollo", 1], "pollos-pukllay": ["parrilla", 1], "horno-de-santa-ana": ["pizza", 5], "pizza-kuntur": ["pizza", 3],
  "mesa-huamanguina": ["puca-picante", 3], "las-tres-ollas": ["combo", 3], "chifa-linterna-roja": ["chaufa", 5], "chifa-jardin-de-jade": ["wantan", 5],
  "burger-del-arco": ["hamburguesa", 0], "mar-de-altura": ["ceviche", 2], "fogon-andino": ["anticucho", 0], "verde-quinua": ["bowl", 3],
  "sangucheria-la-esquina": ["sandwich", 3], "dulce-retablo": ["galletas", 5], "panaderia-santa-ana": ["pan", 4], "cafe-alto-retablo": ["cafe", 4],
  "mercado-fresco": ["verduras", 5], "super-ahorro": ["frutas", 3], "bodega-esquinita-belen": ["verduras", 2], "minimarket-sol": ["huevos", 0],
  "bodega-el-paso": ["frutas", 4], "cava-huamanga": ["vino", 5], "licores-andes": ["vino", 4], "botica-kallpa": ["vitamina", 3],
  "farmacia-bienestar": ["pastilla", 5], "huellitas": ["hueso", 1], "mundo-mascota": ["comida-gato", 5],
};

const NOMBRE_LICENCIA = { cc0: 'CC0 1.0 (dominio público)', pdm: 'Marca de dominio público', by: 'CC BY', 'by-sa': 'CC BY-SA' };
const candidatas = JSON.parse(readFileSync('.ayp-local/fotos-027/candidatas.json', 'utf8'));
const destino = join('public', 'imagenes', 'demo', 'fotos');
mkdirSync(destino, { recursive: true });
const crudo = join('.ayp-local', 'fotos-027', 'originales');
mkdirSync(crudo, { recursive: true });
const ua = { 'User-Agent': 'qatu-food-demo/0.1 (uso local)' };

const trabajos = [
  ...Object.entries(ELEGIDAS).sort().map(([clave, i]) => ({ archivo: `${clave}.webp`, clave, i, ancho: 640, alto: 640 })),
  ...Object.entries(PORTADAS).sort().map(([slug, [clave, i]]) => ({ archivo: `portadas/${slug}.webp`, clave, i, ancho: 1200, alto: 675 })),
];
mkdirSync(join(destino, "portadas"), { recursive: true });
const filas = [];
for (const { archivo, clave, i, ancho, alto } of trabajos) {
  const c = candidatas[clave]?.[i];
  if (!c) { console.log("sin candidata", clave, i); continue; }
  const original = join(crudo, `${clave}-${c.id}.bin`);
  if (!existsSync(original)) {
    const r = await fetch(c.url, { headers: ua, redirect: "follow" });
    if (!r.ok || !/^image\//.test(r.headers.get("content-type") ?? "")) { console.log("falló", clave, i, r.status); continue; }
    writeFileSync(original, Buffer.from(await r.arrayBuffer()));
  }
  try {
    await sharp(original).rotate().resize(ancho, alto, { fit: "cover", position: "attention" }).webp({ quality: ancho > 640 ? 70 : 74 }).toFile(join(destino, archivo));
  } catch (e) { console.log("no se pudo convertir", clave, e.message); continue; }
  filas.push({ archivo, ...c });
  console.log(archivo);
}

const md = [
  '# Atribución de las fotos de demostración',
  '',
  'Fotos con licencia libre obtenidas mediante la API pública de [Openverse](https://openverse.org/) y elegidas a mano',
  '(sin personas reconocibles ni marcas visibles). Cada una fue **recortada (productos 640 × 640, portadas 1200 × 675) y convertida a WebP**.',
  'Las adaptaciones de fotos CC BY se publican con la misma atribución; ninguna implica respaldo del autor.',
  '',
  '**Solo para la demostración local de Qatu Food.** Los comercios reales usarán sus propias fotos. No representan',
  'a ningún negocio de la demostración ni a sus productos reales.',
  '',
  '| Archivo | Título | Autor | Licencia | Fuente |',
  '|---|---|---|---|---|',
  ...filas.map(f => `| \`fotos/${f.archivo}\` | ${(f.titulo || 'Sin título').replace(/\|/g, '/').slice(0, 80)} | ${f.autorUrl ? `[${(f.autor || 'Anónimo').replace(/\|/g, '/')}](${f.autorUrl})` : (f.autor || 'Anónimo').replace(/\|/g, '/')} | [${NOMBRE_LICENCIA[f.licencia] ?? f.licencia} ${f.licencia === 'cc0' || f.licencia === 'pdm' ? '' : f.version}](${f.licenciaUrl}) | [${f.fuente}](${f.pagina}) |`),
  '',
];
writeFileSync(join('public', 'imagenes', 'demo', 'ATRIBUCION.md'), md.join('\n'));
const pesar = d => readdirSync(d).reduce((s, f) => s + (statSync(join(d, f)).isDirectory() ? pesar(join(d, f)) : statSync(join(d, f)).size), 0);
const total = pesar(destino);
const unicas = new Set(filas.map(f => f.id)).size;
console.log(`${filas.length} archivos · ${unicas} fotos distintas · ${(total / 1024).toFixed(0)} KB`);
