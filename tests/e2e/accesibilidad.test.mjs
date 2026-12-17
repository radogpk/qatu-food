import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { abrirNavegador } from './navegador.mjs';

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!['localhost','127.0.0.1'].includes(base.hostname)) throw new Error('Usar el entorno aislado local.');
const motor = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

test('controles, etiquetas, imágenes y contraste de las superficies en navegador móvil', { timeout: 90000 }, async () => {
  const browser = await abrirNavegador();
  const informe = [];
  try {
    const pagina = await browser.newPage({ viewport: { width: 360, height: 800 }, locale: 'es-PE' });
    for (const ruta of ['/', '/tienda/polleria', '/tienda/pizzeria', '/vitrina/polleria', '/gestion', '/ensayo/delivery', '/libro-de-reclamaciones?comercio=polleria', '/terminos', '/tratamiento-de-datos', '/envios']) {
      await pagina.goto(new URL(ruta, base).href, { waitUntil: 'networkidle' });
      await pagina.addScriptTag({ path: motor });
      const hallazgos = await pagina.evaluate(async () => {
        const reglas = ['color-contrast','button-name','label','link-name','image-alt','aria-required-attr'];
        const r = await window.axe.run(document, { runOnly: { type: 'rule', values: reglas } });
        return { infracciones: r.violations.map(v => ({ id: v.id, elementos: v.nodes.map(n => n.target) })),
          requierenRevision: r.incomplete.map(v => ({ id: v.id, elementos: v.nodes.map(n => n.target) })) };
      });
      informe.push({ ruta, ...hallazgos });
    }
    if (process.env.QATU_EVIDENCIA_DIR) await writeFile(join(process.env.QATU_EVIDENCIA_DIR, 'accesibilidad.json'), JSON.stringify(informe, null, 2));
    assert.deepEqual(informe.filter(v => v.infracciones.length), [], 'Consultar el informe por ruta.');
  } finally { await browser.close(); }
});
