// 027 · Nombre definitivo Qatu Food: identificadores, prefijo de referencias y variables QATU_* con alias AYP_*.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { comprobar, leerEntorno } from "../../scripts/comprobar-publicacion.mjs";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { env } = await import("../../src/lib/entorno.ts");
const { MARCA, PREFIJO_REFERENCIA, REFERENCIA_PEDIDO } = await import("../../src/marca.ts");
resolver.deregister();
const marca = JSON.parse(readFileSync("marca.json", "utf8"));

test("027 AC-01 · identificadores de la app, paquete y prefijo salen de marca.json y están aplicados", () => {
  assert.equal(marca.nombre, "Qatu Food");
  assert.match(execFileSync(process.execPath, ["scripts/aplicar-marca.mjs", "--comprobar"], { encoding: "utf8" }), /aplicada en todos/);
  const gradle = readFileSync("movil/android/app/build.gradle.kts", "utf8");
  assert.match(gradle, new RegExp(`applicationId = "${marca.identificadorApp.replaceAll(".", "\\.")}"`));
  assert.match(gradle, new RegExp(`namespace = "${marca.identificadorApp.replaceAll(".", "\\.")}"`));
  assert.ok(existsSync(`movil/android/app/src/main/kotlin/${marca.identificadorApp.replaceAll(".", "/")}/MainActivity.kt`));
  const pbx = readFileSync("movil/ios/Runner.xcodeproj/project.pbxproj", "utf8");
  assert.deepEqual([...new Set(pbx.match(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g))].sort(),
    [`PRODUCT_BUNDLE_IDENTIFIER = ${marca.identificadorApp}.RunnerTests;`, `PRODUCT_BUNDLE_IDENTIFIER = ${marca.identificadorApp};`]);
  assert.match(readFileSync("movil/pubspec.yaml", "utf8"), new RegExp(`^name: ${marca.paqueteDart}$`, "m"));
  assert.equal(JSON.parse(readFileSync("package.json", "utf8")).name, "qatu-food");
  // El esquema nuevo y el anterior abren la app de ensayo.
  const manifiesto = readFileSync("movil/android/app/src/debug/AndroidManifest.xml", "utf8");
  assert.ok(manifiesto.includes(`android:scheme="${marca.esquemaLocal}"`) && manifiesto.includes('android:scheme="ayp-local"'));
  // Ícono nuevo en la web; el anterior ya no existe.
  assert.ok(existsSync("public/marca/qatu-192.png") && existsSync("public/marca/qatu-512.png") && !existsSync("public/marca/ayp-192.png"));
  assert.equal(JSON.parse(readFileSync("public/aplicacion.webmanifest", "utf8")).icons[0].src, "/marca/qatu-192.png");
  assert.equal(MARCA.nombre, marca.nombre);
});

test("027 AC-02 · referencias nuevas con QF- y las anteriores AYP- siguen válidas", () => {
  assert.equal(PREFIJO_REFERENCIA, "QF");
  for (const valida of ["QF-0123ABCD", "qf-0123abcd", "AYP-ABC123", "AYP-0123456789ABCDEF"]) assert.ok(REFERENCIA_PEDIDO.test(valida), valida);
  for (const invalida of ["XX-0123ABCD", "QF-", "QF-12345", "QF-ZZZZZZ", " QF-0123ABCD", "QFAYP-0123ABCD"]) assert.ok(!REFERENCIA_PEDIDO.test(invalida), invalida);
  // Los generadores usan el prefijo de la marca.
  for (const archivo of ["src/compra-servidor/compras.ts", "src/despacho/externo.ts"]) {
    const codigo = readFileSync(archivo, "utf8");
    assert.ok(codigo.includes('PREFIJO_REFERENCIA + "-" + randomBytes') && !codigo.includes('"AYP-" + randomBytes'), archivo);
  }
});

test("027 AC-03 · QATU_* es el nombre oficial y AYP_* un alias temporal; la comprobación previa bloquea si difieren", () => {
  const antes = { q: process.env.QATU_ENSAYO_ALIAS, a: process.env.AYP_ENSAYO_ALIAS };
  try {
    delete process.env.QATU_ENSAYO_ALIAS; delete process.env.AYP_ENSAYO_ALIAS;
    assert.equal(env("ENSAYO_ALIAS"), undefined);
    process.env.AYP_ENSAYO_ALIAS = "anterior";
    assert.equal(env("ENSAYO_ALIAS"), "anterior");
    process.env.QATU_ENSAYO_ALIAS = "nuevo";
    assert.equal(env("ENSAYO_ALIAS"), "nuevo");
    process.env.QATU_ENSAYO_ALIAS = "";
    assert.equal(env("ENSAYO_ALIAS"), "", "Un QATU_ vacío es un valor explícito y no cae al alias.");
  } finally {
    if (antes.q === undefined) delete process.env.QATU_ENSAYO_ALIAS; else process.env.QATU_ENSAYO_ALIAS = antes.q;
    if (antes.a === undefined) delete process.env.AYP_ENSAYO_ALIAS; else process.env.AYP_ENSAYO_ALIAS = antes.a;
  }
  // Una configuración antigua con AYP_DEMO=1 sigue bloqueada (por su nombre nuevo).
  assert.ok(comprobar(leerEntorno("AYP_DEMO=1\nAYP_CORS_LOCAL=1")).bloqueos.some(b => b.variable === "QATU_DEMO"));
  assert.ok(comprobar(leerEntorno("AYP_CORS_LOCAL=1")).bloqueos.some(b => b.variable === "QATU_CORS_LOCAL"));
  // QATU_ manda sobre el alias, y dos valores distintos bloquean.
  const ambos = comprobar(leerEntorno("QATU_URL_PUBLICA=https://qatu.ejemplo-ficticio.invalid\nAYP_URL_PUBLICA=http://127.0.0.1"));
  assert.ok(ambos.bloqueos.some(b => b.variable === "AYP_URL_PUBLICA" && /QATU_URL_PUBLICA/.test(b.motivo)));
  assert.ok(!ambos.bloqueos.some(b => b.variable === "QATU_URL_PUBLICA"));
  // El código de la web solo lee variables mediante env(): no quedan lecturas directas de AYP_.
  const archivos = []; const recorrer = d => readdirSync(d).forEach(n => { const r = d + "/" + n; statSync(r).isDirectory() ? recorrer(r) : /\.tsx?$/.test(n) && archivos.push(r); });
  recorrer("src");
  const directas = archivos.filter(a => !a.endsWith("lib/entorno.ts") && /process\.env(\.|\[["'`])AYP_/.test(readFileSync(a, "utf8")));
  assert.deepEqual(directas, []);
});
