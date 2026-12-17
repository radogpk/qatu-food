import { readdir } from "node:fs/promises";
import { statfs } from "node:fs/promises";
import path from "node:path";
import { estaApagando } from "../../../../../lib/apagado";
import { getPool } from "../../../../../lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Sonda de disponibilidad (/api/v1/salud/lista): verifica BD, migraciones, cola sin atascos y espacio para respaldos. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  if (estaApagando()) {
    return Response.json({ estado: "apagando", baseDatos: "drenando" }, { status: 503, headers });
  }
  try {
    const pool = getPool();
    await pool.query("SELECT 1");

    const dirMig = path.resolve("db/migrations");
    const archivosMig = (await readdir(dirMig).catch(() => [])).filter(f => f.endsWith(".sql"));
    const [{ rows: [migRow] }, { rows: [colaRow] }, { rows: [respRow] }] = await Promise.all([
      pool.query<{ n: number }>("SELECT count(*)::int AS n FROM schema_migrations"),
      pool.query<{ atascados: number; fallidos: number }>(
        `SELECT
           count(*) FILTER (WHERE status='pendiente' AND run_at < now() - interval '5 minutes')::int AS atascados,
           count(*) FILTER (WHERE status='fallido')::int AS fallidos
         FROM jobs`,
      ),
      pool.query<{ ultimo: string | null; estado: string | null }>(
        "SELECT created_at::text AS ultimo, status AS estado FROM backup_runs WHERE kind='semanal_restauracion' ORDER BY created_at DESC LIMIT 1",
      ),
    ]);

    const disco = await statfs(process.cwd()).catch(() => null);
    const libreMb = disco ? Math.round((Number(disco.bavail) * Number(disco.bsize)) / (1024 * 1024)) : null;

    const migracionesAlDia = (migRow?.n ?? 0) >= archivosMig.length;
    const colaSinAtasco = (colaRow?.atascados ?? 0) === 0;
    const espacioOk = libreMb === null || libreMb >= 100;
    const listo = migracionesAlDia && colaSinAtasco && espacioOk;

    return Response.json(
      {
        estado: listo ? "lista" : "degradada",
        baseDatos: "ok",
        migracionesAlDia,
        colaSinAtasco,
        trabajosFallidos: colaRow?.fallidos ?? 0,
        espacioLibreMb: libreMb,
        restauracionSemanal: respRow ? { ultimoEn: respRow.ultimo, estado: respRow.estado } : null,
      },
      { status: listo ? 200 : 503, headers },
    );
  } catch {
    return Response.json({ estado: "no_disponible", baseDatos: "error" }, { status: 503, headers });
  }
}
