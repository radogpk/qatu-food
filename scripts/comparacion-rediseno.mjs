// Genera .ayp-local/rediseno/comparacion.html: cada captura «antes» junto a la v1 («despues») y la v2 («despues-v2») con el mismo nombre.
// Uso: node scripts/comparacion-rediseno.mjs
import { readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join('.ayp-local', 'rediseno');
const antes = readdirSync(join(raiz, 'antes')).filter(f => f.endsWith('.png')).sort();
const nombre = f => f.replace(/\.png$/, '').replace(/^(app-)?\d+-/, '$1').replace(/-/g, ' ');
const celda = (dir, f, etiqueta) => existsSync(join(raiz, dir, f))
  ? `<figure><figcaption>${etiqueta}</figcaption><img src="${dir}/${f}" alt="${etiqueta}: ${nombre(f)}" loading="lazy"></figure>`
  : `<figure><figcaption>${etiqueta}</figcaption><p class="falta">Sin captura</p></figure>`;
const filas = antes.map(f => `<section><h2>${f.replace(/\.png$/, '')}</h2><div class="par">${celda('antes', f, 'Antes')}${celda('despues', f, 'Después v1')}${celda('despues-v2', f, 'Después v2')}</div></section>`).join('\n');

writeFileSync(join(raiz, 'comparacion.html'), `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AYP · rediseño 021: antes, v1 y v2</title>
<style>
@font-face { font-family: "Barlow Condensed"; font-weight: 700; src: url("../../public/fuentes/barlow-condensed-700.woff2") format("woff2"); }
@font-face { font-family: Barlow; font-weight: 400; src: url("../../public/fuentes/barlow-400.woff2") format("woff2"); }
body { margin: 0; background: #F7F5F2; color: #1D1B2F; font: 16px/1.5 Barlow, system-ui, sans-serif; }
header { background: #D6084C; color: #FFFFFF; padding: 2rem clamp(1rem, 4vw, 3rem); }
h1, h2 { font-family: "Barlow Condensed", sans-serif; margin: 0; line-height: 1; }
h1 { font-size: clamp(2.2rem, 6vw, 3.6rem); } header p { margin: .5rem 0 0; max-width: 60ch; }
main { padding: 1rem clamp(1rem, 4vw, 3rem) 4rem; }
section { margin-top: 2.5rem; } h2 { font-size: 1.6rem; }
.par { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.25rem; margin-top: .8rem; align-items: start; }
figure { margin: 0; background: #FFFCF6; border-radius: 18px; padding: .8rem; box-shadow: 0 1px 2px rgb(48 36 32 / .08), 0 8px 24px rgb(48 36 32 / .08); }
figcaption { font-weight: 700; color: #695951; margin-bottom: .5rem; }
img { display: block; width: 100%; max-height: 80vh; object-fit: contain; object-position: top; border-radius: 10px; background: #F2E8D8; }
.falta { color: #7D2A1F; }
</style></head><body>
<header><h1>Rediseño 021 · antes, v1 y v2</h1><p>Capturas locales con datos ficticios. La v2 (7 dic 2026) toma como inspiración la referencia de Behance que envió el fundador: paleta grana, naranja y verde de retablo, cabecera blanca, categorías en círculo y barra del carrito en grana. Mismo flujo y mismos nombres de archivo en las tres columnas.</p></header>
<main>
${filas}
</main></body></html>
`);
console.log(`comparacion.html con ${antes.length} pares`);
