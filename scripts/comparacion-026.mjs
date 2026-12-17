// Genera .ayp-local/rediseno/comparacion-026.html: la v2 del rediseño (antes de 026) junto a la experiencia de app de reparto.
// Uso: node scripts/comparacion-026.mjs
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join('.ayp-local', 'rediseno');
const pares = [
  ['Web · portada (412 px)', 'despues-v2/01-vitrina-movil.png', '026/web-01-inicio.png'],
  ['Web · ficha del local', 'despues-v2/06-carta-vitrina-movil.png', '026/web-05-local.png'],
  ['App · inicio', 'despues-v2/app-01-inicio.png', '026/app-01-inicio.png'],
  ['App · local', 'despues-v2/app-02-carta.png', '026/app-03-local.png'],
  ['App · seguimiento', 'despues-v2/app-05-seguimiento.png', '026/app-06-pedidos.png'],
];
const usados = new Set(pares.map(p => p[2].split('/')[1]));
const nuevas = readdirSync(join(raiz, '026')).filter(f => f.endsWith('.png') && !usados.has(f)).sort();
const figura = (ruta, etiqueta) => existsSync(join(raiz, ruta))
  ? `<figure><figcaption>${etiqueta}</figcaption><img src="${ruta}" alt="${etiqueta}" loading="lazy"></figure>`
  : `<figure><figcaption>${etiqueta}</figcaption><p class="falta">Sin captura</p></figure>`;
const filas = pares.map(([t, a, d]) => `<section><h2>${t}</h2><div class="par">${figura(a, 'Antes (v2, 021)')}${figura(d, 'Ahora (026)')}</div></section>`).join('\n');
const sueltas = nuevas.map(f => figura('026/' + f, f.replace(/\.png$/, '').replace(/-/g, ' '))).join('\n');

writeFileSync(join(raiz, 'comparacion-026.html'), `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AYP · 026 experiencia de app de reparto</title>
<style>
@font-face { font-family: "Barlow Condensed"; font-weight: 700; src: url("../../public/fuentes/barlow-condensed-700.woff2") format("woff2"); }
@font-face { font-family: Barlow; font-weight: 400; src: url("../../public/fuentes/barlow-400.woff2") format("woff2"); }
body { margin: 0; background: #F7F5F2; color: #1D1B2F; font: 16px/1.5 Barlow, system-ui, sans-serif; }
header { background: #D6084C; color: #FFFFFF; padding: 2rem clamp(1rem, 4vw, 3rem); }
h1, h2 { font-family: "Barlow Condensed", sans-serif; margin: 0; line-height: 1; }
h1 { font-size: clamp(2.2rem, 6vw, 3.6rem); } header p { margin: .5rem 0 0; max-width: 70ch; }
main { padding: 1rem clamp(1rem, 4vw, 3rem) 4rem; } section { margin-top: 2.5rem; } h2 { font-size: 1.6rem; }
.par { display: grid; grid-template-columns: repeat(2, minmax(0, 26rem)); gap: 1.25rem; margin-top: .8rem; align-items: start; }
.galeria { display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); gap: 1.25rem; margin-top: .8rem; align-items: start; }
figure { margin: 0; background: #FFFFFF; border-radius: 18px; padding: .8rem; box-shadow: 0 8px 24px rgb(29 27 47 / .08); }
figcaption { font-weight: 700; color: #5E5A66; margin-bottom: .5rem; }
img { display: block; width: 100%; max-height: 85vh; object-fit: contain; object-position: top; border-radius: 10px; background: #EFEDEA; }
.falta { color: #A8063C; }
</style></head><body>
<header><h1>026 · App de reparto: antes y ahora</h1><p>Capturas locales con la semilla de demostración (27 comercios ficticios de Huamanga e ilustraciones propias). Web a 412 px con Chromium local; app Flutter compilada para web (recursos locales, sin CDN) a 412 px. Nombre de trabajo: Qatu Food. Nada salió del equipo.</p></header>
<main>
${filas}
<section><h2>Pantallas nuevas</h2><div class="galeria">${sueltas}</div></section>
</main></body></html>
`);
console.log(`comparacion-026.html con ${pares.length} pares y ${nuevas.length} pantallas nuevas`);
