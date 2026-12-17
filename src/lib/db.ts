import { Pool } from "pg";
import { detenerCiclo } from "../avisos/ciclo.ts";
import { registrarManejadorApagado } from "./apagado.ts";

const server = globalThis as typeof globalThis & {
  aypPool?: Pool;
};

async function cerrarSoloPool() {
  if (server.aypPool) {
    await server.aypPool.end().catch(() => {});
    server.aypPool = undefined;
  }
}

export function normalizarUrlPg(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.searchParams.get("sslmode") === "require" && !u.searchParams.get("sslrootcert") && !u.searchParams.get("uselibpqcompat")) {
      u.searchParams.set("uselibpqcompat", "true");
      return u.href;
    }
  } catch { /* sin ajuste */ }
  return rawUrl;
}

export function getPool(): Pool {
  if (!server.aypPool) {
    if (!process.env.DATABASE_URL) throw new Error("Configura DATABASE_URL.");
    const max = Math.max(2, Math.min(50, Number(process.env.QATU_DB_POOL_MAX ?? 12) || 12));
    server.aypPool = new Pool({
      connectionString: normalizarUrlPg(process.env.DATABASE_URL),
      max,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 15000,
      statement_timeout: 10000,
      idle_in_transaction_session_timeout: 30000,
    });
    server.aypPool.on("error", () => console.error("Se interrumpió una conexión inactiva de PostgreSQL."));

    // Único manejador de SIGTERM/SIGINT registrado a través de src/lib/apagado.ts (con NEXT_MANUAL_SIG_HANDLE=1).
    registrarManejadorApagado(cerrarSoloPool);
  }
  return server.aypPool;
}

export async function cerrarPoolOrdenadamente() {
  await detenerCiclo(5_000).catch(() => {});
  await cerrarSoloPool();
}
