import { randomBytes } from "node:crypto";
import pg from "pg";
import { localConnection, migrate } from "../../scripts/db.mjs";

/** Solo crea y retira la base nueva de esta ejecución, nunca la base de desarrollo. */
export async function baseTemporal() {
  const local = localConnection();
  local.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: local.href });
  await admin.connect();
  const database = "ayp_prueba_" + randomBytes(12).toString("hex");
  let pool;
  let created = false;
  async function close() {
    try {
      if (pool) await pool.end();
      if (created) await admin.query('DROP DATABASE "' + database + '"');
    } finally {
      await admin.end();
    }
  }
  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    created = true;
    local.pathname = "/" + database;
    pool = new pg.Pool({ connectionString: local.href });
    const connection = await pool.connect();
    try { await migrate(connection); } finally { connection.release(); }
    return { pool, databaseUrl: local.href, close };
  } catch (error) {
    await close();
    throw error;
  }
}
