import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { resolverConexionScript } from "../../scripts/db.mjs";
import { crearAdminCon2FA, validarModoConfirmacionAuto, validarSinArgumentoPassword } from "../../scripts/crear-admin.mjs";

const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const { getPool } = await import("../../src/lib/db.ts");
const { confirmarConfiguracionTotp, generarCodigoTotp, iniciarConfiguracionTotp } = await import("../../src/gestion/totp.ts");
resolver.deregister();

let base;
before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
});

after(async () => {
  await getPool().end().catch(() => {});
  await base?.close();
});

test("038 A2 · crear-admin rechaza --password, rechaza --confirmar-auto en prod/HTTPS, revierte con código inválido y permite ingreso", async () => {
  assert.throws(() => validarSinArgumentoPassword(["--login", "x", "--password", "abc"]), /--password/);
  assert.throws(() => validarModoConfirmacionAuto(true, { NODE_ENV: "production" }), /NODE_ENV=production/);
  assert.throws(() => validarModoConfirmacionAuto(true, { NODE_ENV: "development", QATU_URL_PUBLICA: "https://qatu.pe" }), /HTTPS/);

  // Código incorrecto en crearAdminCon2FA revierte/rechaza sin activar 2FA
  const c = await base.pool.connect();
  try {
    await c.query("BEGIN");
    await assert.rejects(
      () => crearAdminCon2FA(c, { login: "admin.mal", password: "ClaveFuerte#2026!", codigoConfirmacion: "000000", confirmarAuto: false }),
      { code: "2FA_INVALIDO" },
    );
    await c.query("ROLLBACK");

    await c.query("BEGIN");
    const creado = await crearAdminCon2FA(c, { login: "admin.038", password: "ClaveFuerte#2026!", confirmarAuto: true }, { NODE_ENV: "test" });
    await c.query("COMMIT");
    assert.ok(creado.secreto);
    assert.equal(creado.codigosRecuperacion.length, 10);
    assert.ok(generarCodigoTotp(creado.secreto).length === 6);
  } finally {
    c.release();
  }
});

test("038 A3 · confirmarConfiguracionTotp devuelve 409 2FA_YA_ACTIVO si ya está activo y respeta last_step", async () => {
  const sal = randomBytes(16).toString("hex");
  const hash = "scrypt:" + sal + ":" + scryptSync("ClaveFuerte#2026!", sal, 64).toString("hex");
  await base.pool.query("INSERT INTO platform_admins(id, login, password_hash) VALUES('adm-038-a3', 'admin.a3', $1)", [hash]);

  const init = await iniciarConfiguracionTotp(base.pool, "admin.a3");
  const cod = generarCodigoTotp(init.secreto);
  // Simular que este paso ya fue usado previamente (last_step = paso actual)
  await base.pool.query("UPDATE admin_totp SET last_step=$1 WHERE login='admin.a3'", [Math.floor(Date.now() / 30_000)]);
  await assert.rejects(
    () => confirmarConfiguracionTotp(base.pool, "admin.a3", cod),
    { code: "2FA_INVALIDO" },
  );

  // Con last_step limpio confirma, y un segundo intento de confirmar da 409 2FA_YA_ACTIVO
  await base.pool.query("UPDATE admin_totp SET last_step=NULL WHERE login='admin.a3'");
  await confirmarConfiguracionTotp(base.pool, "admin.a3", cod);
  await assert.rejects(
    () => confirmarConfiguracionTotp(base.pool, "admin.a3", cod),
    { status: 409, code: "2FA_YA_ACTIVO" },
  );
});

test("038 A4 · scripts de administración exigen --base-remota y NODE_ENV=production para URL no local", () => {
  const remota = "postgres://qatu:clave@postgres:5432/qatu_food";
  assert.throws(() => resolverConexionScript([], { NODE_ENV: "production" }, remota), /--base-remota/);
  assert.throws(() => resolverConexionScript(["--base-remota"], { NODE_ENV: "development" }, remota), /NODE_ENV=production/);
  const ok = resolverConexionScript(["--base-remota"], { NODE_ENV: "production" }, remota);
  assert.equal(ok.esRemota, true);
  assert.equal(ok.host, "postgres");
  assert.equal(ok.base, "qatu_food");
});
