// 040 B3 + 041 §1 · Despliegue secuencial sin cortes con verificación de migraciones compatibles, migración previa y rollback automático.
// Uso: node scripts/desplegar.mjs [-f docker-compose.ensayo.yml ...] [--espera-s 60] [--sin-build] [--simular-fallo-salud]
import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

const execFileAsync = promisify(execFile);

export function analizarSqlMigracion(sql) {
  const sinComentarios = String(sql ?? "")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\r\n]*/g, " ");
  const reglas = [
    { regla: "DROP", regex: /\bDROP\s+(?:TABLE|COLUMN|INDEX|VIEW|CONSTRAINT|TYPE|SCHEMA|FUNCTION|TRIGGER)\b/i },
    { regla: "RENAME", regex: /\bRENAME\s+(?:COLUMN|TO|TABLE)\b/i },
    { regla: "ALTER ... TYPE", regex: /\bALTER\s+TABLE\b[\s\S]*?\bALTER\s+COLUMN\b[\s\S]*?\bTYPE\b/i },
  ];
  const hallazgos = [];
  for (const { regla, regex } of reglas) {
    const m = regex.exec(sinComentarios);
    if (m) hallazgos.push({ regla, fragmento: m[0].replace(/\s+/g, " ").trim() });
  }
  return { compatible: hallazgos.length === 0, hallazgos };
}

export function verificarMigracionesNuevas(dirMigraciones = "db/migrations", aplicadas = []) {
  const setAplicadas = aplicadas instanceof Set ? aplicadas : new Set(aplicadas);
  let archivos = [];
  try {
    archivos = readdirSync(dirMigraciones).filter(f => f.endsWith(".sql")).sort();
  } catch {
    return { advertencias: [] };
  }
  const advertencias = [];
  for (const archivo of archivos) {
    if (setAplicadas.has(archivo)) continue;
    const sql = readFileSync(join(dirMigraciones, archivo), "utf8");
    const res = analizarSqlMigracion(sql);
    for (const h of res.hallazgos) {
      advertencias.push({ archivo, regla: h.regla, fragmento: h.fragmento });
    }
  }
  return { advertencias };
}

function leerArgs(argv) {
  const composeFiles = [];
  let envFile = null;
  let esperaS = 60;
  let sinBuild = false;
  let simularFalloSalud = false;
  let permitirEnsayo = false;
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === "-f" || argv[i] === "--compose") && argv[i + 1]) {
      composeFiles.push(argv[++i]);
    } else if (argv[i] === "--env-file" && argv[i + 1]) {
      envFile = argv[++i];
    } else if (argv[i] === "--espera-s" && argv[i + 1]) {
      esperaS = Math.max(5, Math.min(300, Number(argv[++i]) || 60));
    } else if (argv[i] === "--sin-build") {
      sinBuild = true;
    } else if (argv[i] === "--simular-fallo-salud") {
      simularFalloSalud = true;
    } else if (argv[i] === "--permitir-ensayo") {
      permitirEnsayo = true;
    }
  }
  if (!composeFiles.length) composeFiles.push("docker-compose.ensayo.yml");
  return { composeFiles, envFile, esperaS, sinBuild, simularFalloSalud, permitirEnsayo };
}

async function dockerCompose(composeFiles, args, envExtra = {}, envFile = null) {
  const flags = composeFiles.flatMap(f => ["-f", f]);
  if (envFile) flags.push("--env-file", envFile);
  const { stdout, stderr } = await execFileAsync("docker", ["compose", ...flags, ...args], {
    env: { ...process.env, ...envExtra },
    maxBuffer: 10 * 1024 * 1024,
  });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

async function imagenActualServicio(composeFiles, servicio) {
  try {
    const { stdout: cid } = await dockerCompose(composeFiles, ["ps", "-q", servicio]);
    if (!cid) return { imageId: null, repoTag: null };
    const { stdout: info } = await execFileAsync("docker", ["inspect", "--format", "{{.Image}}|{{.Config.Image}}", cid.split(/\r?\n/)[0]]);
    const [imageId, repoTag] = info.trim().split("|");
    return { imageId: imageId || null, repoTag: repoTag || null };
  } catch {
    return { imageId: null, repoTag: null };
  }
}

async function esperarServicioSano(composeFiles, servicio, esperaS) {
  const limite = Date.now() + esperaS * 1000;
  while (Date.now() < limite) {
    try {
      const { stdout: cid } = await dockerCompose(composeFiles, ["ps", "-q", servicio]);
      const id = cid.split(/\r?\n/)[0]?.trim();
      if (id) {
        const { stdout: st } = await execFileAsync("docker", [
          "inspect",
          "--format",
          "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}",
          id,
        ]);
        if (st.trim() === "healthy" || st.trim() === "running") {
          return true;
        }
      }
    } catch { /* reintentar */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  return false;
}

async function rollbackServicio(composeFiles, servicio, previo, envFile = null) {
  if (previo?.imageId && previo?.repoTag) {
    await execFileAsync("docker", ["tag", previo.imageId, previo.repoTag]).catch(() => {});
  }
  await dockerCompose(composeFiles, ["up", "-d", "--no-deps", "--no-build", "--force-recreate", servicio], {}, envFile);
  await esperarServicioSano(composeFiles, servicio, 60);
}

export async function ejecutarDespliegue(opciones) {
  const inicio = Date.now();
  const { composeFiles, envFile = null, esperaS = 60, sinBuild = false, simularFalloSalud = false, permitirEnsayo = false } = opciones;

  const prev1 = await imagenActualServicio(composeFiles, "app1");
  const prev2 = await imagenActualServicio(composeFiles, "app2");

  if (!sinBuild) {
    await dockerCompose(composeFiles, ["build", "app1", "app2"], {}, envFile);
  }

  let compJson = null;
  try {
    const { stdout } = await dockerCompose(
      composeFiles,
      ["run", "--rm", "--no-deps", "-T", "app1", "node", "scripts/comprobar-publicacion.mjs", "--entorno-proceso", "--consultar-base", "--json"],
      {},
      envFile,
    );
    compJson = JSON.parse(stdout);
  } catch (err) {
    if (err?.stdout) {
      try { compJson = JSON.parse(String(err.stdout)); } catch {}
    }
    if (!compJson) throw err;
  }
  const bloqueosRelevantes = permitirEnsayo
    ? (compJson.bloqueos ?? []).filter(b => b.variable === "QATU_ENSAYO_PUBLICO")
    : (compJson.bloqueos ?? []);
  if (bloqueosRelevantes.length > 0) {
    return {
      ok: false,
      rollback: false,
      motivo: `comprobar-publicacion bloqueó el despliegue: ${bloqueosRelevantes.map(b => `${b.variable}: ${b.motivo}`).join("; ")}`,
      duracionMs: Date.now() - inicio,
    };
  }

  // Migraciones compatibles con la versión anterior antes de rotar instancias
  let aplicadas = [];
  try {
    const { stdout: aplicadasRaw } = await dockerCompose(
      composeFiles,
      [
        "run",
        "--rm",
        "--no-deps",
        "-T",
        "app1",
        "node",
        "-e",
        "import pg from 'pg'; import { opcionesConexionPg } from './scripts/db.mjs'; const p = new pg.Pool(opcionesConexionPg(new URL(process.env.DATABASE_URL))); try { const r = await p.query('SELECT name FROM schema_migrations'); console.log(JSON.stringify(r.rows.map(x => x.name))); } catch { console.log('[]'); } finally { await p.end(); }",
      ],
      {},
      envFile,
    );
    aplicadas = JSON.parse(aplicadasRaw || "[]");
  } catch { /* base nueva sin schema_migrations */ }

  const { advertencias: advertenciasMigraciones } = verificarMigracionesNuevas("db/migrations", aplicadas);
  for (const adv of advertenciasMigraciones) {
    console.warn(`[AVISO migración incompatible] ${adv.archivo}: contiene ${adv.regla} (${adv.fragmento}). Verifica compatibilidad con la versión anterior.`);
  }

  await dockerCompose(
    composeFiles,
    [
      "run",
      "--rm",
      "--no-deps",
      "-T",
      "app1",
      "node",
      "-e",
      "import pg from 'pg'; import { migrate, opcionesConexionPg } from './scripts/db.mjs'; const p = new pg.Pool(opcionesConexionPg(new URL(process.env.DATABASE_URL))); const c = await p.connect(); try { await migrate(c); } finally { c.release(); await p.end(); }",
    ],
    {},
    envFile,
  );

  const t1 = Date.now();
  await dockerCompose(composeFiles, ["up", "-d", "--no-deps", "--no-build", "--force-recreate", "app1"], {}, envFile);
  const sano1 = simularFalloSalud ? false : await esperarServicioSano(composeFiles, "app1", esperaS);
  if (!sano1) {
    await rollbackServicio(composeFiles, "app1", prev1, envFile);
    return {
      ok: false,
      rollback: true,
      servicioFallido: "app1",
      motivo: simularFalloSalud ? "fallo_salud_simulado" : `app1 no quedó sana en ${esperaS} s`,
      duracionMs: Date.now() - inicio,
    };
  }
  const app1Ms = Date.now() - t1;

  const t2 = Date.now();
  await dockerCompose(composeFiles, ["up", "-d", "--no-deps", "--no-build", "--force-recreate", "app2"], {}, envFile);
  const sano2 = await esperarServicioSano(composeFiles, "app2", esperaS);
  if (!sano2) {
    await rollbackServicio(composeFiles, "app2", prev2, envFile);
    await rollbackServicio(composeFiles, "app1", prev1, envFile);
    return {
      ok: false,
      rollback: true,
      servicioFallido: "app2",
      motivo: `app2 no quedó sana en ${esperaS} s`,
      duracionMs: Date.now() - inicio,
    };
  }
  const app2Ms = Date.now() - t2;

  return {
    ok: true,
    rollback: false,
    advertenciasMigraciones,
    app1Ms,
    app2Ms,
    duracionMs: Date.now() - inicio,
  };
}

const esPrincipal = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (esPrincipal) {
  const opts = leerArgs(process.argv.slice(2));
  const res = await ejecutarDespliegue(opts);
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
