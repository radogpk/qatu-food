import assert from 'node:assert/strict';
import test from 'node:test';
import { abrirPerfilDeInstalacion } from './navegador.mjs';

test('la vitrina ofrece instalación y recupera el catálogo después de una desconexión', async () => {
  const base = new URL(process.env.QATU_PRUEBAS_URL);
  assert.ok(['localhost','127.0.0.1'].includes(base.hostname) && base.port !== '3000');
  const contexto = await abrirPerfilDeInstalacion();
  try {
    const pagina = await contexto.newPage();
    await pagina.goto(base.href);
    const manifiesto = await pagina.locator('link[rel=manifest]').getAttribute('href');
    const ficha = await (await contexto.request.get(new URL(manifiesto, base).href)).json();
    assert.equal(ficha.start_url, '/');
    assert.equal(ficha.display, 'standalone');
    for (const icono of ficha.icons) {
      const png = await (await contexto.request.get(new URL(icono.src, base).href)).body();
      assert.equal(png.toString('ascii',1,4),'PNG');
      assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icono.sizes);
    }
    await pagina.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const cdp = await contexto.newCDPSession(pagina);
    assert.deepEqual((await cdp.send('Page.getAppManifest')).errors, []);
    assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, []);
    await contexto.setOffline(true);
    await pagina.goto(new URL('/vitrina/polleria', base).href);
    await pagina.getByRole('heading',{name:'Sin conexión'}).waitFor();
    assert.deepEqual(await pagina.evaluate(() => caches.keys()), []);
    assert.equal(await pagina.evaluate(async () => {
      try { await fetch('/api/v1/pedidos', {method:'POST',body:'{}'}); return 'enviado'; }
      catch { return 'sin conexión'; }
    }), 'sin conexión');
    await contexto.setOffline(false);
    await pagina.getByRole('link',{name:'Volver a la vitrina'}).click();
    await pagina.getByRole('heading',{name:'Todos los locales', exact:true}).waitFor();
    await pagina.goto(new URL('/tienda/pizzeria', base).href);
    assert.equal(await pagina.locator('link[rel=manifest]').count(),0);
  } finally { await contexto.close(); }
});
