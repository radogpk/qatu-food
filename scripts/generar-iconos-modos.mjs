// 028 · Íconos de las apps de cada modo: «Qatu Food Socios» (tinta) y «Qatu Food Repartidor» (naranja). Misma palabra y flor
// que el ícono del comprador (Barlow Condensed 700, OFL, local) más una cinta con el modo. Se dibujan con el Chromium local.
// Contenido dentro del 80 % central para íconos «maskable». Uso: node scripts/generar-iconos-modos.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirNavegador } from '../tests/e2e/navegador.mjs';

const raiz = join(import.meta.dirname, '..');
const marca = JSON.parse(readFileSync(join(raiz, 'marca.json'), 'utf8'));
const fuente = readFileSync(join(raiz, 'public/fuentes/barlow-condensed-700.woff2')).toString('base64');
const petalo = 'M50 45C41 34 36 23 43 12c2 5 5 7 7 8 3-2 5-5 7-8 7 12 2 22-7 33Z';
const flor = (color, centro) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${[0, 45, 90, 135, 180, 225, 270, 315]
  .map(g => `<path transform="rotate(${g} 50 50)" d="${petalo}" fill="${color}"/>`).join('')}<circle cx="50" cy="50" r="9" fill="${centro}"/></svg>`;
const modos = [
  { id: 'socios', fondo: '#1D1B2F', palabra: '#FFFFFF', flor: '#F28C1B', cinta: '#D6084C', textoCinta: '#FFFFFF', etiqueta: 'SOCIOS' },
  { id: 'repartidor', fondo: '#F28C1B', palabra: '#1D1B2F', flor: '#D6084C', cinta: '#1D1B2F', textoCinta: '#FFFFFF', etiqueta: 'REPARTO' },
];
const pagina = m => `<!doctype html><html><head><style>
@font-face { font-family: Qatu; font-weight: 700; src: url(data:font/woff2;base64,${fuente}) format('woff2'); }
html, body { margin: 0; }
#icono { width: 1024px; height: 1024px; background: ${m.fondo}; position: relative; overflow: hidden; }
#flor { position: absolute; width: 160px; height: 160px; left: 50%; top: 150px; transform: translateX(-50%); }
#palabra { position: absolute; left: 0; right: 0; top: 300px; text-align: center; font: 700 330px/1 Qatu, sans-serif; color: ${m.palabra}; letter-spacing: -6px; }
#cinta { position: absolute; left: 50%; top: 660px; transform: translateX(-50%); padding: 22px 46px 18px; border-radius: 26px; background: ${m.cinta};
  font: 700 118px/1 Qatu, sans-serif; letter-spacing: 8px; color: ${m.textoCinta}; white-space: nowrap; }
</style></head><body><div id="icono"><div id="flor">${flor(m.flor, '#FFFFFF')}</div><div id="palabra">${marca.logotipo[0]}</div><div id="cinta">${m.etiqueta}</div></div></body></html>`;

const nav = await abrirNavegador();
try {
  const p = await nav.newPage({ viewport: { width: 1024, height: 1024 } });
  const vista = await nav.newPage({ viewport: { width: 512, height: 512 } });
  for (const m of modos) {
    await p.setContent(pagina(m));
    await p.evaluate(() => document.fonts.ready);
    const maestro = await p.locator('#icono').screenshot({ type: 'png' });
    await vista.setContent(`<img id="i" src="data:image/png;base64,${maestro.toString('base64')}">`);
    for (const lado of [192, 512]) {
      await vista.setViewportSize({ width: lado, height: lado });
      await vista.evaluate(l => { const i = document.getElementById('i'); i.style.cssText = `display:block;width:${l}px;height:${l}px`; document.body.style.margin = '0'; return i.decode(); }, lado);
      writeFileSync(join(raiz, `public/marca/qatu-${m.id}-${lado}.png`), await vista.locator('#i').screenshot({ type: 'png' }));
    }
  }
  console.log(`Íconos de ${modos.map(m => m.id).join(' y ')} generados.`);
} finally { await nav.close(); }
