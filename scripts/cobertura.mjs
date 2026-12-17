import { randomBytes, scryptSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { localConnection } from "./db.mjs";

function texto(valor, campo, max = 80) {
  if (typeof valor !== "string" || !valor.trim() || valor.trim().length > max) throw new Error("Revisa el campo " + campo + ".");
  return valor.trim();
}
function entero(valor, campo) {
  if (!Number.isSafeInteger(valor) || valor < 0 || valor > 2147483647) throw new Error("Revisa el entero " + campo + ".");
  return valor;
}
function unicos(lista, clave, tipo) {
  if (new Set(lista.map(clave)).size !== lista.length) throw new Error("Hay " + tipo + " repetidos en la ficha.");
}
function leerFicha(ficha, pausar) {
  const id = texto(ficha.operador?.id, "operador.id");
  const login = texto(ficha.operador?.login, "operador.login");
  if (!Array.isArray(ficha.franjas) || !ficha.franjas.length) throw new Error("La ficha debe indicar las franjas afectadas.");
  const franjas = ficha.franjas.map(f => {
    const zona = texto(f.zona, "zona"), franja = texto(f.franja, "franja");
    if (pausar) return { zona, franja };
    const inicio = texto(f.inicio, "inicio"), corte = texto(f.corte, "corte");
    const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!hora.test(inicio) || !(hora.test(corte) || corte === "24:00") || inicio >= corte) throw new Error("Indica inicio y fin del mismo día en hora de Lima, HH:mm.");
    const cupo = entero(f.cupo, "cupo"), envio = entero(f.envioCentimos, "envioCentimos"), operador = entero(f.operadorCentimos, "operadorCentimos");
    if (operador > envio) throw new Error("El importe del operador supera la tarifa del envío.");
    return { zona, franja, inicio, corte, cupo, envio, operador };
  });
  unicos(franjas, f => JSON.stringify([f.zona, f.franja]), "turnos");
  if (!pausar && (!Array.isArray(ficha.sedes) || !ficha.sedes.length)) throw new Error("Indica las sedes que atenderá el operador.");
  const sedes = pausar ? [] : ficha.sedes.map(s => ({ id: texto(s.sede, "sede"), comercio: texto(s.comercio, "comercio") }));
  unicos(sedes, b => b.id, "identificadores de sede");
  return { id, login, passwordEnv: ficha.operador.passwordEnv, sedes, franjas };
}

/** El llamador entrega una conexión dedicada de PostgreSQL durante la transacción. */
export async function aplicarCobertura(client, modo, ficha) {
  if (!["aplicar", "pausar"].includes(modo)) throw new Error("Elige aplicar o pausar.");
  const pausa = modo === "pausar";
  const f = leerFicha(ficha, pausa);
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(118004005, hashtext($1))", [f.id]);
    const actual = (await client.query("SELECT login FROM delivery_carriers WHERE id=$1", [f.id])).rows[0];
    if (actual && actual.login !== f.login) throw new Error("El identificador ya pertenece a otra cuenta de operador.");
    if (!actual) {
      if (pausa) throw new Error("El operador que se quiere pausar aún no existe.");
      if (typeof f.passwordEnv !== "string" || !/^(QATU|AYP)_CLAVE_[A-Z0-9_]+$/.test(f.passwordEnv)) throw new Error("Indica el nombre de la variable de contraseña individual en passwordEnv.");
      const clave = process.env[f.passwordEnv];
      if (!clave || clave.length < 12) throw new Error("Falta la contraseña local de al menos 12 caracteres en " + f.passwordEnv + ".");
      const sal = randomBytes(16).toString("hex");
      const hash = "scrypt:" + sal + ":" + scryptSync(clave, sal, 64).toString("hex");
      await client.query("INSERT INTO delivery_carriers(id,login,password_hash) VALUES($1,$2,$3)", [f.id, f.login, hash]);
    }
    for (const sede of f.sedes) {
      await client.query(`INSERT INTO delivery_branches(branch_id, carrier_id)
        SELECT b.id,$3 FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.id=$1 AND b.merchant_id=$2 AND m.published
        ON CONFLICT(branch_id) DO NOTHING`, [sede.id, sede.comercio, f.id]);
      const asociada = await client.query(`SELECT 1 FROM delivery_branches d JOIN branches b ON d.branch_id=b.id
        JOIN merchants m ON m.id=b.merchant_id WHERE b.id=$1 AND m.id=$2 AND m.published AND d.carrier_id=$3`, [sede.id,sede.comercio,f.id]);
      if (!asociada.rowCount) throw new Error("Revisa la sede " + sede.id + ", su comercio publicado y su operador asignado.");
    }
    for (const r of f.franjas) {
      if (pausa) {
        const aplicada = await client.query("UPDATE delivery_rules SET capacity=0 WHERE carrier_id=$1 AND zone=$2 AND slot=$3", [f.id, r.zona, r.franja]);
        if (!aplicada.rowCount) throw new Error("No existe esa zona y franja para el operador indicado.");
      } else {
        await client.query(`INSERT INTO delivery_rules(carrier_id,zone,slot,starts_at,cutoff,capacity,fee_cents,carrier_cents)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(carrier_id,zone,slot) DO UPDATE SET
          starts_at=excluded.starts_at,cutoff=excluded.cutoff,capacity=excluded.capacity,fee_cents=excluded.fee_cents,carrier_cents=excluded.carrier_cents`,
          [f.id, r.zona, r.franja, r.inicio, r.corte, r.cupo, r.envio, r.operador]);
      }
    }
    await client.query("COMMIT");
    return { operador: f.id, sedes: f.sedes.length, franjas: f.franjas.length, modo };
  } catch (e) { await client.query("ROLLBACK"); throw e; }
}

async function main() {
  const [modo, archivo] = process.argv.slice(2);
  if (!archivo || !["aplicar", "pausar"].includes(modo)) throw new Error("Usa cobertura.mjs aplicar|pausar ruta/a/ficha.json");
  const ficha = JSON.parse(await readFile(archivo, "utf8"));
  const client = new pg.Client({ connectionString: localConnection().href });
  await client.connect();
  try { console.log(await aplicarCobertura(client, modo, ficha)); } finally { await client.end(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(e => { console.error(e.message); process.exitCode = 1; });
}
