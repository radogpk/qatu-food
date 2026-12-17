import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { migrate, opcionesConexionPg, REPARTIDORES_DEMO, resolverConexionScript } from "./db.mjs";

const LOGINS_SEMILLA_PERSONAL = ["dueno.a", "encargado.a", "cocina.a", "dueno.b"];
const LOGINS_SEMILLA_REPARTIDOR = REPARTIDORES_DEMO.map(r => r.login);
const IDS_SEMILLA_REPARTIDOR = REPARTIDORES_DEMO.map(r => r.id);

/**
 * 036/037 · Prepara una base de datos limpia para producción (sin datos de demostración ni prueba).
 * Se niega a correr si hay flags de prueba/demo o rastros de la semilla en la base.
 */
export async function prepararProduccion(pool, entorno = process.env) {
  if (entorno.QATU_DEMO === "1" || entorno.AYP_DEMO === "1") {
    throw new Error("Negado: QATU_DEMO=1 está activo. Desactívalo antes de preparar producción.");
  }
  if (entorno.QATU_PRUEBAS_URL || entorno.AYP_PRUEBAS_URL) {
    throw new Error("Negado: QATU_PRUEBAS_URL está definido. Retíralo en producción.");
  }
  if (entorno.QATU_RELOJ_PRUEBA || entorno.AYP_RELOJ_PRUEBA) {
    throw new Error("Negado: QATU_RELOJ_PRUEBA está definido. Retíralo en producción.");
  }

  const client = await pool.connect();
  try {
    await migrate(client);

    const { rows: [estado] } = await client.query(
      `SELECT
         (SELECT count(*)::int FROM merchants WHERE id LIKE 'DEMO-%' OR domain='polleria.test' OR demo=true) AS comercios_demo,
         (SELECT count(*)::int FROM orders) AS pedidos,
         (SELECT count(*)::int FROM delivery_riders WHERE id = ANY($1::text[]) OR login = ANY($2::text[])) AS repartidores_demo,
         (SELECT count(*)::int FROM staff WHERE login = ANY($3::text[])) AS personal_semilla,
         (SELECT count(*)::int FROM platform_admins) AS admins_existentes,
         ((SELECT count(*)::int FROM buyer_codes WHERE used_at IS NULL)
           + (SELECT count(*)::int FROM sms_simulado)) AS codigos_pendientes`,
      [IDS_SEMILLA_REPARTIDOR, LOGINS_SEMILLA_REPARTIDOR, LOGINS_SEMILLA_PERSONAL],
    );
    if ((estado?.comercios_demo ?? 0) > 0) {
      throw new Error("Negado: se encontraron comercios de demostración en la base. Usa una base vacía.");
    }
    if ((estado?.pedidos ?? 0) > 0) {
      throw new Error("Negado: la base ya contiene pedidos existentes. Usa una base limpia.");
    }
    if ((estado?.repartidores_demo ?? 0) > 0) {
      throw new Error("Negado: se encontraron repartidores de REPARTIDORES_DEMO en la base.");
    }
    if ((estado?.personal_semilla ?? 0) > 0) {
      throw new Error("Negado: se encontró personal de la semilla en la base.");
    }
    if ((estado?.admins_existentes ?? 0) > 0) {
      throw new Error("Negado: ya existe al menos un administrador en platform_admins. Usa una base sin administradores previos.");
    }
    if ((estado?.codigos_pendientes ?? 0) > 0) {
      throw new Error("Negado: existen códigos de ingreso pendientes en buyer_codes o sms_simulado.");
    }

    await client.query("BEGIN");
    await client.query(
      `INSERT INTO cities(slug, name, region, active)
       VALUES('huamanga', 'Ayacucho (Huamanga)', 'Ayacucho', true)
       ON CONFLICT (slug) DO UPDATE SET active=true`,
    );
    await client.query("INSERT INTO pilot_config(id) VALUES(true) ON CONFLICT (id) DO NOTHING");
    await client.query(
      `INSERT INTO marketing_budgets(month, cap_cents, spent_cents)
       VALUES(to_char((now() AT TIME ZONE 'America/Lima'), 'YYYY-MM'), 0, 0)
       ON CONFLICT (month) DO NOTHING`,
    );
    await client.query("COMMIT");
    return { ok: true, ciudad: "huamanga", presupuestoInicialCentimos: 0 };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const conn = resolverConexionScript(args, process.env);
  console.error(`Conectando a host=${conn.host} base=${conn.base}${conn.esRemota ? " (remota)" : ""}`);
  if (conn.esRemota && process.stdin.isTTY && !args.includes("--si")) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const resp = (await rl.question(`Confirma escribiendo el nombre de la base (${conn.base}): `)).trim();
      if (resp !== conn.base) throw new Error("Confirmación cancelada: el nombre de la base no coincide.");
    } finally {
      rl.close();
    }
  }
  const pool = new pg.Pool(opcionesConexionPg(conn.url));
  try {
    const res = await prepararProduccion(pool, process.env);
    console.log(JSON.stringify(res));
  } finally {
    await pool.end();
  }
}
