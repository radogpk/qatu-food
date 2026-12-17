import { readFileSync, unlinkSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { crearAdministrador, migrate, opcionesConexionPg, resolverConexionScript } from "./db.mjs";
import { confirmarConfiguracionTotp, generarCodigoTotp, iniciarConfiguracionTotp } from "../src/gestion/totp.ts";

export function validarModoConfirmacionAuto(confirmarAuto, entorno = process.env) {
  if (!confirmarAuto) return;
  const urlPub = (entorno.QATU_URL_PUBLICA ?? entorno.AYP_URL_PUBLICA ?? "").trim();
  if (urlPub.toLowerCase().startsWith("https://")) {
    throw new Error("Negado: --confirmar-auto no está permitido con QATU_URL_PUBLICA en HTTPS.");
  }
  if (entorno.NODE_ENV === "production" && entorno.QATU_ENSAYO_LOCAL !== "1") {
    throw new Error("Negado: --confirmar-auto no está permitido en NODE_ENV=production.");
  }
}

export function validarSinArgumentoPassword(args) {
  if (args.some(a => a === "--password" || a.startsWith("--password="))) {
    throw new Error("Negado: no pases --password por argumentos; usa consola interactiva o QATU_ADMIN_PASSWORD_FILE.");
  }
}

async function leerSinEco(mensaje) {
  if (!process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    try {
      return (await rl.question(mensaje)).trim();
    } finally {
      rl.close();
    }
  }
  return await new Promise((resolve, reject) => {
    process.stderr.write(mensaje);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    let buf = "";
    const onData = chunk => {
      for (const ch of chunk.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(wasRaw);
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stderr.write("\n");
          resolve(buf.trim());
          return;
        }
        if (ch === "\u0003") {
          stdin.setRawMode(wasRaw);
          stdin.pause();
          stdin.removeListener("data", onData);
          reject(new Error("Cancelado por el usuario."));
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          buf = buf.slice(0, -1);
        } else {
          buf += ch;
        }
      }
    };
    stdin.on("data", onData);
  });
}

export async function crearAdminCon2FA(client, { login, password, codigoConfirmacion, confirmarAuto = codigoConfirmacion === undefined }, entorno = process.env) {
  validarModoConfirmacionAuto(confirmarAuto, entorno);
  if (!password || password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    throw new Error("La contraseña debe tener al menos 12 caracteres, mayúscula, minúscula, número y símbolo.");
  }
  await crearAdministrador(client, login, password);
  const init = await iniciarConfiguracionTotp(client, login);
  const codigo = confirmarAuto ? generarCodigoTotp(init.secreto) : String(codigoConfirmacion ?? "").trim();
  const conf = await confirmarConfiguracionTotp(client, login, codigo);
  if (confirmarAuto) {
    await client.query("UPDATE admin_totp SET last_step=NULL WHERE login=$1", [login]);
  }
  return {
    login,
    secreto: init.secreto,
    otpauthUri: init.otpauthUri,
    codigosRecuperacion: conf.codigosRecuperacion,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  validarSinArgumentoPassword(args);
  let login = "";
  let confirmarAuto = false;
  let si = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--login") login = args[i + 1] ?? "";
    if (args[i] === "--confirmar-auto") confirmarAuto = true;
    if (args[i] === "--si") si = true;
  }
  validarModoConfirmacionAuto(confirmarAuto, process.env);

  const conn = resolverConexionScript(args, process.env);
  console.error(`Conectando a host=${conn.host} base=${conn.base}${conn.esRemota ? " (remota)" : ""}`);

  let rl = null;
  const passFile = process.env.QATU_ADMIN_PASSWORD_FILE?.trim();
  let password = "";
  const client = new pg.Client(opcionesConexionPg(conn.url));
  try {
    if (conn.esRemota && process.stdin.isTTY && !si) {
      rl = createInterface({ input: process.stdin, output: process.stderr });
      const resp = (await rl.question(`Confirma escribiendo el nombre de la base (${conn.base}): `)).trim();
      rl.close();
      rl = null;
      if (resp !== conn.base) throw new Error("Confirmación cancelada: el nombre de la base no coincide.");
    }
    if (!login) {
      rl = createInterface({ input: process.stdin, output: process.stderr });
      login = (await rl.question("Login del administrador (ej. luis.admin): ")).trim();
      rl.close();
      rl = null;
    }
    if (passFile) {
      password = readFileSync(passFile, "utf8").trim();
    } else {
      password = await leerSinEco("Contraseña fuerte (>=12 chars, mayúscula, minúscula, número y símbolo): ");
    }

    await client.connect();
    await migrate(client);
    await client.query("BEGIN");
    await crearAdministrador(client, login, password);
    const init = await iniciarConfiguracionTotp(client, login);

    let codigoConfirmacion = "";
    if (confirmarAuto) {
      codigoConfirmacion = generarCodigoTotp(init.secreto);
    } else {
      const qr = await import("qrcode").then(m => m.default ?? m).catch(() => null);
      if (qr) {
        const qrAscii = await qr.toString(init.otpauthUri, { type: "terminal", small: true });
        console.error("\nEscanea este código QR en tu app de autenticación:");
        console.error(qrAscii);
      }
      console.error("URI otpauth:", init.otpauthUri);
      console.error("Secreto Base32:", init.secreto);
      rl = createInterface({ input: process.stdin, output: process.stderr });
      codigoConfirmacion = (await rl.question("Ingresa el primer código TOTP de 6 dígitos para confirmar: ")).trim();
      rl.close();
      rl = null;
    }

    const conf = await confirmarConfiguracionTotp(client, login, codigoConfirmacion);
    if (confirmarAuto) {
      await client.query("UPDATE admin_totp SET last_step=NULL WHERE login=$1", [login]);
    }
    await client.query("COMMIT");
    console.log(JSON.stringify({
      login,
      secreto: init.secreto,
      otpauthUri: init.otpauthUri,
      codigosRecuperacion: conf.codigosRecuperacion,
    }, null, 2));
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    if (passFile) {
      try { unlinkSync(passFile); } catch {}
    }
    rl?.close();
    await client.end().catch(() => {});
  }
}
