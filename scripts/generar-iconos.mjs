// 027 · Ícono de Qatu Food: palabra «Qatu» (Barlow Condensed 700, OFL, local) en blanco sobre grana, con la flor del retablo
// en naranja. Se dibuja con el Chromium local; nada sale del equipo. Todo el contenido queda dentro del 80 % central para
// que los íconos «maskable» y adaptativos no lo recorten.
// Uso: node scripts/generar-iconos.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { abrirNavegador } from '../tests/e2e/navegador.mjs';

const raiz = join(import.meta.dirname, '..');
const marca = JSON.parse(readFileSync(join(raiz, 'marca.json'), 'utf8'));
const fuente = readFileSync(join(raiz, 'public/fuentes/barlow-condensed-700.woff2')).toString('base64');
const petalo = 'M50 45C41 34 36 23 43 12c2 5 5 7 7 8 3-2 5-5 7-8 7 12 2 22-7 33Z';
const flor = (color, centro) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${[0, 45, 90, 135, 180, 225, 270, 315]
  .map(g => `<path transform="rotate(${g} 50 50)" d="${petalo}" fill="${color}"/>`).join('')}<circle cx="50" cy="50" r="9" fill="${centro}"/></svg>`;
const palabra = marca.logotipo[0];
const pagina = `<!doctype html><html><head><style>
@font-face { font-family: Qatu; font-weight: 700; src: url(data:font/woff2;base64,${fuente}) format('woff2'); }
html, body { margin: 0; }
#icono { width: 1024px; height: 1024px; background: #D6084C; position: relative; overflow: hidden; }
#palabra { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-46%); text-align: center;
  font: 700 380px/1 Qatu, sans-serif; color: #FFFFFF; letter-spacing: -6px; }
#flor { position: absolute; width: 190px; height: 190px; left: 50%; top: 180px; transform: translateX(-50%); }
</style></head><body><div id="icono"><div id="flor">${flor('#F28C1B', '#FFFFFF')}</div><div id="palabra">${palabra}</div></div></body></html>`;

const destinos = [
  ...[['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]
    .map(([d, t]) => [`movil/android/app/src/main/res/mipmap-${d}/ic_launcher.png`, t]),
  ['movil/web/icons/Icon-192.png', 192], ['movil/web/icons/Icon-512.png', 512],
  ['movil/web/icons/Icon-maskable-192.png', 192], ['movil/web/icons/Icon-maskable-512.png', 512],
  ['movil/web/favicon.png', 32],
  ['public/marca/qatu-192.png', 192], ['public/marca/qatu-512.png', 512],
];
const contenidoIos = JSON.parse(readFileSync(join(raiz, 'movil/ios/Runner/Assets.xcassets/AppIcon.appiconset/Contents.json'), 'utf8'));
for (const i of contenidoIos.images) {
  const lado = Math.round(parseFloat(i.size) * parseInt(i.scale));
  destinos.push([`movil/ios/Runner/Assets.xcassets/AppIcon.appiconset/${i.filename}`, lado]);
}

const nav = await abrirNavegador();
try {
  const p = await nav.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.setContent(pagina);
  await p.evaluate(() => document.fonts.ready);
  const maestro = await p.locator('#icono').screenshot({ type: 'png' });
  const vista = await nav.newPage({ viewport: { width: 1024, height: 1024 } });
  await vista.setContent(`<img id="i" src="data:image/png;base64,${maestro.toString('base64')}">`);
  const hechos = new Set();
  for (const [archivo, lado] of destinos) {
    if (hechos.has(archivo)) continue; hechos.add(archivo);
    await vista.setViewportSize({ width: lado, height: lado });
    await vista.evaluate(l => { const i = document.getElementById('i'); i.style.cssText = `display:block;width:${l}px;height:${l}px`; document.body.style.margin = '0'; return i.decode(); }, lado);
    const ruta = join(raiz, archivo);
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, await vista.locator('#i').screenshot({ type: 'png' }));
  }
  writeFileSync(join(raiz, '.ayp-local/icono-qatu-1024.png'), maestro);
  console.log(`${hechos.size} íconos de «${palabra}» generados.`);
} finally { await nav.close(); }
for (const viejo of ['public/marca/ayp-192.png', 'public/marca/ayp-512.png']) if (existsSync(join(raiz, viejo))) rmSync(join(raiz, viejo));
