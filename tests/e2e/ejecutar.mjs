import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { baseTemporal } from '../integration/base-temporal.mjs';
import { demoMerchants, importMerchants } from '../../scripts/db.mjs';

// Cada archivo trabaja con una instalación y una base propias, incluso si un caso falla.
async function correrSuite(archivo) {
  const reserva = net.createServer();
  reserva.listen(0, '127.0.0.1');
  await once(reserva, 'listening');
  const puerto = reserva.address().port;
  await new Promise(resolve => reserva.close(resolve));
  const datos = await baseTemporal();
  let servidor;
  let salidaServidor;
  try {
    const cliente = await datos.pool.connect();
    try {
      for (const comercio of await demoMerchants()) {
        const inicio = performance.now();
        await importMerchants(cliente, [comercio], false);
        await importMerchants(cliente, [comercio], true);
        console.log('Alta de ensayo', comercio.id, Math.round(performance.now() - inicio), 'ms');
      }
    } finally { cliente.release(); }
    const base = 'http://127.0.0.1:' + puerto;
    const entorno = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', DATABASE_URL: datos.databaseUrl,
      QATU_RELOJ_PRUEBA: '2026-12-13T15:00:00-05:00',
      QATU_METRICAS_TOKEN: process.env.QATU_METRICAS_TOKEN || 'qatu-metricas-prueba-local',
      QATU_CLAVE_DOCUMENTOS: process.env.QATU_CLAVE_DOCUMENTOS || 'clave-documentos-pruebas-locales-32chars',
      QATU_PRUEBAS_URL: base, QATU_EVIDENCIA_DIR: resolve(process.env.QATU_EVIDENCIA_DIR ?? '.ayp-local/evidencia-001') };
    mkdirSync(entorno.QATU_EVIDENCIA_DIR, { recursive: true });
    servidor = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(puerto)],
      { env: entorno, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    salidaServidor = once(servidor, 'exit');
    let diagnostico = '';
    servidor.stderr.on('data', trozo => { diagnostico = (diagnostico + trozo).slice(-2500); });
    let disponible = false;
    for (let i = 0; i < 90 && servidor.exitCode === null; i++) {
      try { disponible = (await fetch(base + '/api/v1/salud', { signal: AbortSignal.timeout(1200) })).ok; }
      catch { /* La escucha puede abrir después del primer intento. */ }
      if (disponible) break;
      await pausa(300);
    }
    if (!disponible) throw new Error('El servidor de prueba no inició. ' + diagnostico);
    const proceso = spawn(process.execPath, ['--test', archivo], { stdio: 'inherit', env: entorno, windowsHide: true });
    const [codigo] = await once(proceso, 'exit');
    if (codigo !== 0) throw new Error('Falló ' + archivo + '. ' + diagnostico);
  } finally {
    if (servidor && servidor.exitCode === null && servidor.signalCode === null) servidor.kill();
    if (salidaServidor) await salidaServidor;
    await datos.close();
  }
}

if (!existsSync('.next/BUILD_ID')) throw new Error('Ejecuta primero pnpm run build.');
const solicitados = process.argv.slice(2);
const suites = solicitados.length ? solicitados : [
  'tests/integration/catalogo.test.mjs',
  'movil/tool/contrato-local.test.mjs',
  ...readdirSync('tests/e2e').filter(n => n.endsWith('.test.mjs')).sort().map(n => join('tests/e2e', n)),
];
for (const suite of suites) await correrSuite(suite);
