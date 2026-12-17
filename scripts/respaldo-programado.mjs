import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { localConnection } from "./db.mjs";

const ejecutar = promisify(execFile);

function binarioPg(nombre) {
  const win = `C:\\Program Files\\PostgreSQL\\17\\bin\\${nombre}.exe`;
  return process.platform === "win32" ? win : nombre;
}

async function sha256Archivo(ruta) {
  const buf = await readFile(ruta);
  return createHash("sha256").update(buf).digest("hex");
}

async function aplicarRetencion(dir, maxArchivos) {
  const lista = (await readdir(dir).catch(() => []))
    .filter(f => f.endsWith(".dump"))
    .sort()
    .reverse();
  for (const viejo of lista.slice(maxArchivos)) {
    await rm(path.join(dir, viejo), { force: true });
    await rm(path.join(dir, `${viejo}.sha256`), { force: true });
  }
}

export async function ejecutarRespaldoProgramado(opts = {}) {
  const inicio = Date.now();
  const baseDir = path.resolve(opts.dir ?? ".ayp-local/respaldos-programados");
  const dirDiarios = path.join(baseDir, "diarios");
  const dirSemanales = path.join(baseDir, "semanales");
  const dirMensuales = path.join(baseDir, "mensuales");
  await Promise.all([
    mkdir(dirDiarios, { recursive: true }),
    mkdir(dirSemanales, { recursive: true }),
    mkdir(dirMensuales, { recursive: true }),
  ]);

  const ahora = opts.ahora ?? new Date();
  const fecha = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(ahora);
  const stamp = `${fecha}-${ahora.getTime()}`;
  const archivo = path.join(dirDiarios, `qatu-${stamp}.dump`);

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("Falta DATABASE_URL para el respaldo programado.");

  await ejecutar(binarioPg("pg_dump"), ["--format=custom", "--no-owner", "--no-privileges", `--file=${archivo}`, dbUrl]);
  const hash = await sha256Archivo(archivo);
  await writeFile(`${archivo}.sha256`, `${hash}  ${path.basename(archivo)}\n`, "utf8");
  const info = await stat(archivo);

  if (opts.semanal || ahora.getUTCDay() === 0) {
    const dest = path.join(dirSemanales, `qatu-sem-${fecha}.dump`);
    await copyFile(archivo, dest);
    await writeFile(`${dest}.sha256`, `${hash}  ${path.basename(dest)}\n`, "utf8");
  }
  if (opts.mensual || ahora.getUTCDate() === 1) {
    const dest = path.join(dirMensuales, `qatu-mes-${fecha.slice(0, 7)}.dump`);
    await copyFile(archivo, dest);
    await writeFile(`${dest}.sha256`, `${hash}  ${path.basename(dest)}\n`, "utf8");
  }

  await aplicarRetencion(dirDiarios, 7);
  await aplicarRetencion(dirSemanales, 4);
  await aplicarRetencion(dirMensuales, 3);

  const pool = new pg.Pool({ connectionString: dbUrl });
  let restauracion = null;
  try {
    await pool.query(
      `INSERT INTO backup_runs(kind, status, file_path, sha256, size_bytes, duration_ms, detail)
       VALUES('diario', 'ok', $1, $2, $3, $4, 'Copia diaria con retención 7/4/3')`,
      [archivo, hash, info.size, Date.now() - inicio],
    );

    if (opts.restaurarSemanal) {
      const tRest = Date.now();
      const local = localConnection();
      local.pathname = "/postgres";
      const admin = new pg.Client({ connectionString: local.href });
      await admin.connect();
      const dbTmp = `ayp_respaldo_tmp_${randomBytes(8).toString("hex")}`;
      let tmpPool = null;
      let created = false;
      try {
        await admin.query(`CREATE DATABASE "${dbTmp}" TEMPLATE template0`);
        created = true;
        local.pathname = `/${dbTmp}`;
        await ejecutar(binarioPg("pg_restore"), ["--no-owner", "--no-privileges", `--dbname=${local.href}`, archivo]);
        tmpPool = new pg.Pool({ connectionString: local.href });
        const { rows: [ver] } = await tmpPool.query(
          "SELECT (SELECT count(*)::int FROM orders) AS orders, (SELECT count(*)::int FROM jobs) AS jobs",
        );
        restauracion = { ok: true, orders: ver.orders, jobs: ver.jobs, ms: Date.now() - tRest };
        await pool.query(
          `INSERT INTO backup_runs(kind, status, file_path, sha256, size_bytes, duration_ms, detail)
           VALUES('semanal_restauracion', 'ok', $1, $2, $3, $4, $5)`,
          [archivo, hash, info.size, restauracion.ms, `Verificadas tablas en base temporal (orders=${ver.orders})`],
        );
      } finally {
        if (tmpPool) await tmpPool.end();
        if (created) await admin.query(`DROP DATABASE "${dbTmp}"`);
        await admin.end();
      }
    }
  } finally {
    await pool.end();
  }

  return { archivo, sha256: hash, bytes: info.size, restauracion };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  const args = new Set(process.argv.slice(2));
  const res = await ejecutarRespaldoProgramado({
    semanal: args.has("--semanal"),
    mensual: args.has("--mensual"),
    restaurarSemanal: args.has("--restaurar-semanal"),
  });
  console.log(JSON.stringify(res, null, 2));
}
