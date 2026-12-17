import { existsSync, readdirSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

function opcionesChromium() {
  const almacen = process.env.PLAYWRIGHT_BROWSERS_PATH || (platform() === 'win32'
    ? join(process.env.LOCALAPPDATA || homedir(), 'ms-playwright')
    : join(homedir(), '.cache', 'ms-playwright'));
  const candidatos = [process.env.QATU_CHROMIUM ?? process.env.AYP_CHROMIUM, chromium.executablePath()];
  if (existsSync(almacen)) {
    for (const nombre of readdirSync(almacen).filter((n) => /^chromium-\d+$/.test(n)).sort().reverse()) {
      for (const archivo of ['chrome-win64/chrome.exe', 'chrome-linux64/chrome', 'chrome-linux/chrome']) {
        candidatos.push(join(almacen, nombre, archivo));
      }
    }
  }
  candidatos.push('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium');
  const executablePath = candidatos.find(p => p && existsSync(p));
  if (!executablePath) throw new Error('Indica en QATU_CHROMIUM la ruta de un Chromium o Edge instalado en el equipo.');
  return {
    executablePath, headless: true,
    args: ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-proxy-server',
      '--host-resolver-rules=MAP *.test 127.0.0.1,EXCLUDE localhost'],
  };
}

export const abrirNavegador = () => chromium.launch(opcionesChromium());

// Chromium deshabilita la instalación en incógnito. Un directorio temporal vacío crea un perfil de ensayo normal.
export const abrirPerfilDeInstalacion = () => chromium.launchPersistentContext('', opcionesChromium());
