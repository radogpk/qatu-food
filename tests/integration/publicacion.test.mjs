import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { comprobar, leerEntorno, PROVEEDORES_IMPLEMENTADOS } from "../../scripts/comprobar-publicacion.mjs";

const SECRETO = "s3creto-de-firma-ficticio-0123456789abcdef";
const CLAVE = "ClaveFicticiaRemota-77";
const produccionFicticia = [
  `DATABASE_URL=postgresql://ayp_app:${CLAVE}@db.ejemplo-ficticio.invalid:5432/ayp?sslmode=require`,
  "NODE_ENV=production",
  "QATU_PROVEEDOR_COMPROBANTES=ose-ficticio",
  "QATU_PROVEEDOR_PAGOS=pasarela-ficticia",
  "QATU_PROVEEDOR_PUSH=fcm-ficticio",
  `QATU_PASARELA_SECRETO="${SECRETO}"`,
  "QATU_URL_PUBLICA=https://ayp.ejemplo-ficticio.invalid",
  "QATU_RUC=20000000001",
  "QATU_RAZON_SOCIAL=AYP Ficticia S.A.C.",
  "QATU_DOMICILIO=Jr. Ficticio 123, Huamanga",
  "QATU_CORREO_ATENCION=atencion@ejemplo-ficticio.invalid",
  "QATU_PROXIES_CONFIABLES=1",
  "QATU_METRICAS_TOKEN=metricas-ficticio-0123456789abcdef",
  "QATU_CLAVE_DOCUMENTOS=clave-documentos-ficticia-0123456789abcdef",
].join("\n");

function correr(archivo) {
  try { return { codigo: 0, salida: execFileSync(process.execPath, ["scripts/comprobar-publicacion.mjs", "--env", archivo], { encoding: "utf8" }) }; }
  catch (e) { return { codigo: e.status, salida: String(e.stdout) + String(e.stderr) }; }
}

test("025 · AC-02 con la configuración de ejemplo la comprobación responde «No lista» y sale con 1", () => {
  const { codigo, salida } = correr(".env.example");
  assert.equal(codigo, 1);
  assert.match(salida, /^No lista: \d+ bloqueo/m);
  assert.match(salida, /DATABASE_URL: apunta a la base de datos local/);
  assert.match(salida, /QATU_PROVEEDOR_PAGOS: el proveedor de pagos es simulado/);
  assert.match(salida, /QATU_URL_PUBLICA: falta la dirección pública/);
  assert.doesNotMatch(salida, /CAMBIAR_CLAVE_LOCAL/);
});

test("025 · AC-02 una configuración de producción ficticia solo queda bloqueada por proveedores sin implementar, sin mostrar secretos", () => {
  const dir = mkdtempSync(join(tmpdir(), "ayp-025-"));
  try {
    const archivo = join(dir, "produccion.env");
    writeFileSync(archivo, produccionFicticia);
    const { codigo, salida } = correr(archivo);
    assert.equal(codigo, 1);
    const lineas = salida.trim().split(/\r?\n/).slice(1);
    assert.deepEqual(lineas.map(l => l.split(":")[0].slice(2)).sort(), ["QATU_PROVEEDOR_COMPROBANTES", "QATU_PROVEEDOR_PAGOS", "QATU_PROVEEDOR_PUSH"]);
    assert.ok(lineas.every(l => l.includes("no está implementado")));
    assert.ok(!salida.includes(SECRETO) && !salida.includes(CLAVE));

    // Si esos proveedores existieran, la misma configuración estaría lista.
    const antes = structuredClone(PROVEEDORES_IMPLEMENTADOS);
    try {
      PROVEEDORES_IMPLEMENTADOS.comprobantes.push("ose-ficticio");
      PROVEEDORES_IMPLEMENTADOS.pagos.push("pasarela-ficticia");
      PROVEEDORES_IMPLEMENTADOS.push.push("fcm-ficticio");
      assert.deepEqual(comprobar(leerEntorno(produccionFicticia)), { lista: true, bloqueos: [] });
      // La pasarela simulada, un secreto corto, HTTP o los límites desactivados vuelven a bloquear.
      const r = comprobar(leerEntorno(produccionFicticia + "\nQATU_PASARELA_SIMULADA=1\nQATU_PASARELA_SECRETO=corto\nQATU_URL_PUBLICA=http://qatu.ejemplo-ficticio.invalid\nQATU_SIN_LIMITE=1"));
      assert.equal(r.lista, false);
      assert.deepEqual(r.bloqueos.map(x => x.variable).sort(), ["QATU_PASARELA_SECRETO", "QATU_PASARELA_SIMULADA", "QATU_SIN_LIMITE", "QATU_URL_PUBLICA"]);
      // 026 · La semilla de demostración (comercios ficticios) no puede llegar a producción.
      const demo = comprobar(leerEntorno(produccionFicticia + "\nQATU_DEMO=1\nQATU_CORS_LOCAL=1"));
      assert.deepEqual(demo.bloqueos.map(x => x.variable), ["QATU_DEMO", "QATU_CORS_LOCAL"]);
      // Una base sin TLS también bloquea.
      const sinTls = comprobar(leerEntorno(produccionFicticia.replace("?sslmode=require", "")));
      assert.deepEqual(sinTls.bloqueos.map(x => x.variable), ["DATABASE_URL"]);
      // 039 A2 · > 1 proxy confiable bloquea sin QATU_PROXIES_CONFIABLES_MOTIVO y pasa con motivo.
      const sinMotivo = comprobar(leerEntorno(produccionFicticia.replace("QATU_PROXIES_CONFIABLES=1", "QATU_PROXIES_CONFIABLES=2")));
      assert.deepEqual(sinMotivo.bloqueos.map(x => x.variable), ["QATU_PROXIES_CONFIABLES"]);
      const conMotivo = comprobar(leerEntorno(produccionFicticia.replace("QATU_PROXIES_CONFIABLES=1", "QATU_PROXIES_CONFIABLES=2\nQATU_PROXIES_CONFIABLES_MOTIVO=Cloudflare + Caddy")));
      assert.deepEqual(conMotivo, { lista: true, bloqueos: [] });
    } finally { Object.assign(PROVEEDORES_IMPLEMENTADOS, antes); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("039 A2 · Caddyfile.produccion y Caddyfile.ensayo-https no contienen trusted_proxies", () => {
  for (const archivo of ["Caddyfile.produccion", "Caddyfile.ensayo-https"]) {
    const contenido = readFileSync(archivo, "utf8");
    assert.doesNotMatch(contenido, /trusted_proxies/, `${archivo} no debe aceptar trusted_proxies`);
  }
});

test("039 A3 · ensayo-docker rechaza NODE_TLS_REJECT_UNAUTHORIZED=0 fuera de localhost", async () => {
  const { validarSeguridadTls } = await import("../../scripts/ensayo-docker.mjs");
  assert.throws(
    () => validarSeguridadTls("https://qatu.ejemplo-ficticio.invalid", { NODE_TLS_REJECT_UNAUTHORIZED: "0" }),
    /NODE_TLS_REJECT_UNAUTHORIZED=0/,
  );
  assert.doesNotThrow(() => validarSeguridadTls("https://localhost", { NODE_TLS_REJECT_UNAUTHORIZED: "0" }));

  const dir = mkdtempSync(join(tmpdir(), "ayp-039-tls-"));
  try {
    const envPath = join(dir, ".env.remoto");
    writeFileSync(envPath, "QATU_DOMINIO=qatu.ejemplo-ficticio.invalid\n");
    let fallo = false;
    try {
      execFileSync(process.execPath, ["scripts/ensayo-docker.mjs", "--env", envPath], {
        env: { ...process.env, NODE_TLS_REJECT_UNAUTHORIZED: "0" },
        encoding: "utf8",
      });
    } catch (e) {
      fallo = e.status !== 0 && /NODE_TLS_REJECT_UNAUTHORIZED=0/.test(String(e.stderr));
    }
    assert.equal(fallo, true, "ensayo-docker.mjs debe negarse a arrancar con NODE_TLS_REJECT_UNAUTHORIZED=0 fuera de localhost");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
