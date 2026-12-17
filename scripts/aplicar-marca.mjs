// Lleva el nombre visible de /marca.json a la app Flutter y a los archivos estáticos que no pueden importarlo.
// La web (Next.js) lo importa directamente desde src/marca.ts.
//   node scripts/aplicar-marca.mjs              escribe los cambios
//   node scripts/aplicar-marca.mjs --comprobar  sale con 1 si algún archivo no coincide (lo usa la suite)
// No toca identificadores internos: applicationId/paquete (ayp_compras), CFBundleName, base de datos, variables AYP_*.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..');
const marca = JSON.parse(readFileSync(join(raiz, 'marca.json'), 'utf8'));
if (typeof marca.nombre !== 'string' || !/^[\p{L}\p{N} .'&-]{2,30}$/u.test(marca.nombre)) throw new Error('marca.json: nombre inválido');
if (!Array.isArray(marca.logotipo) || marca.logotipo.length !== 2) throw new Error('marca.json: logotipo debe tener dos partes');
// Android: segmentos en minúscula que empiezan con letra; Dart: snake_case; prefijo: 2 a 4 letras mayúsculas.
const RESERVADAS = new Set(['abstract', 'case', 'class', 'default', 'do', 'final', 'for', 'if', 'import', 'int', 'new', 'package', 'public', 'return', 'static', 'switch', 'this', 'void', 'while']);
if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(marca.identificadorApp ?? '') || marca.identificadorApp.split('.').some(s => RESERVADAS.has(s)))
  throw new Error('marca.json: identificadorApp inválido para Android e iOS');
if (!/^[a-z][a-z0-9_]*$/.test(marca.paqueteDart ?? '')) throw new Error('marca.json: paqueteDart inválido');
if (!/^[A-Z]{2,4}$/.test(marca.prefijoReferencia ?? '') || marca.prefijoReferencia === 'AYP') throw new Error('marca.json: prefijoReferencia inválido');
if (!/^[a-z][a-z0-9+.-]*$/.test(marca.esquemaLocal ?? '')) throw new Error('marca.json: esquemaLocal inválido');
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const dart = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\$/g, '\\$') + "'";

const arranque = `<div id="arranque" aria-hidden="true" style="position:fixed;inset:0;display:grid;place-items:center;background:#D6084C;color:#FFFFFF;font:700 30px/1 system-ui,sans-serif;letter-spacing:.01em">${xml(marca.nombre)}</div>`;

/** Cada destino: archivo y lista de [expresión, reemplazo]. Cada expresión debe encontrarse. */
const destinos = [
  ['movil/lib/marca.dart', null, () => `// Generado por scripts/aplicar-marca.mjs desde /marca.json. No editar a mano.
const marcaNombre = ${dart(marca.nombre)};
const marcaLogotipo = [${marca.logotipo.map(dart).join(', ')}];
const marcaLema = ${dart(marca.lema)};
`],
  ['movil/android/app/src/main/AndroidManifest.xml', [[/android:label="[^"]*"/, `android:label="${xml(marca.nombre)}"`]]],
  ['movil/ios/Runner/Info.plist', [
    [/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${xml(marca.nombre)}$2`],
    [/(<key>CFBundleName<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${marca.paqueteDart}$2`],
  ]],
  ['movil/ios/Runner/Info-Debug.plist', [
    [/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${xml(marca.nombre)}$2`],
    [/(<key>CFBundleName<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${marca.paqueteDart}$2`],
  ]],
  // 027 · Identificadores (nombre definitivo). Cambiar identificadorApp exige mover MainActivity.kt: se comprueba abajo.
  ['movil/android/app/build.gradle.kts', [
    [/namespace = "[^"]*"/, `namespace = "${marca.identificadorApp}"`],
    [/applicationId = "[^"]*"/, `applicationId = "${marca.identificadorApp}"`],
  ]],
  ['movil/ios/Runner.xcodeproj/project.pbxproj', [
    [/PRODUCT_BUNDLE_IDENTIFIER = [A-Za-z0-9.\-]+?(\.RunnerTests)?;/g, (_, pruebas) => `PRODUCT_BUNDLE_IDENTIFIER = ${marca.identificadorApp}${pruebas ?? ''};`],
  ]],
  ['movil/pubspec.yaml', [[/^name: .*$/m, `name: ${marca.paqueteDart}`]]],
  ['movil/web/index.html', [
    [/<meta name="apple-mobile-web-app-title" content="[^"]*">/, `<meta name="apple-mobile-web-app-title" content="${xml(marca.nombre)}">`],
    [/<title>[^<]*<\/title>/, `<title>${xml(marca.nombre)}</title>`],
    [/<div id="arranque"[^>]*>[^<]*<\/div>/, arranque],
  ]],
  ['movil/web/manifest.json', [
    [/"name": "[^"]*"/, `"name": ${JSON.stringify(marca.nombre)}`],
    [/"short_name": "[^"]*"/, `"short_name": ${JSON.stringify(marca.nombre)}`],
    [/"description": "[^"]*"/, `"description": ${JSON.stringify(`App del comprador de ${marca.nombre} (vista local de desarrollo).`)}`],
  ]],
  ['public/aplicacion.webmanifest', [
    [/"name": "[^"]*"/, `"name": ${JSON.stringify(marca.nombre)}`],
    [/"short_name": "[^"]*"/, `"short_name": ${JSON.stringify(marca.nombre)}`],
    [/"description": "[^"]*"/, `"description": ${JSON.stringify(marca.descripcion)}`],
  ]],
];

const comprobar = process.argv.includes('--comprobar');
const distintos = [];
for (const [archivo, reglas, generar] of destinos) {
  const ruta = join(raiz, archivo);
  let actual = '';
  try { actual = readFileSync(ruta, 'utf8'); } catch { if (!generar) throw new Error(`Falta ${archivo}`); }
  let nuevo = actual;
  if (generar) nuevo = generar();
  else for (const [expresion, reemplazo] of reglas) {
    if (!expresion.test(nuevo)) throw new Error(`${archivo}: no se encontró ${expresion}`);
    nuevo = nuevo.replace(expresion, reemplazo);
  }
  if (nuevo === actual) continue;
  distintos.push(archivo);
  if (!comprobar) writeFileSync(ruta, nuevo);
}
// La actividad principal de Android debe vivir en la carpeta y el paquete del identificador.
const actividad = join(raiz, 'movil/android/app/src/main/kotlin', ...marca.identificadorApp.split('.'), 'MainActivity.kt');
let paqueteActividad = '';
try { paqueteActividad = readFileSync(actividad, 'utf8'); } catch { /* falta */ }
if (!paqueteActividad.startsWith(`package ${marca.identificadorApp}\n`) && !paqueteActividad.startsWith(`package ${marca.identificadorApp}\r\n`)) {
  console.log(`Mueve MainActivity.kt a ${actividad} con «package ${marca.identificadorApp}».`);
  process.exit(1);
}
// Las pruebas de la app importan el paquete Dart por su nombre.
for (const prueba of ['movil/test/compra_test.dart', 'movil/test/portada_test.dart']) {
  if (!readFileSync(join(raiz, prueba), 'utf8').includes(`package:${marca.paqueteDart}/`)) distintos.push(prueba + ' (importa otro paquete)');
}
if (comprobar && distintos.length) {
  console.log(`La marca «${marca.nombre}» no está aplicada en: ${distintos.join(', ')}. Ejecuta node scripts/aplicar-marca.mjs`);
  process.exit(1);
}
console.log(comprobar ? `Marca «${marca.nombre}» aplicada en todos los archivos.` : `Marca «${marca.nombre}»: ${distintos.length} archivo(s) actualizados${distintos.length ? ': ' + distintos.join(', ') : ''}.`);
