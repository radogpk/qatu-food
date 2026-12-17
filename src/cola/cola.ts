import type { Pool, PoolClient } from "pg";

type Base = Pool | PoolClient;

export type Trabajo = {
  id: string;
  tipo: string;
  payload: Record<string, unknown>;
  estado: string;
  intentos: number;
  maxIntentos: number;
  ultimoError: string | null;
  ejecutarEn: string;
  creadoEn: string;
};

export type ManejadorTrabajo = (payload: Record<string, unknown>, trabajo: Trabajo) => Promise<void>;

export async function encolarTrabajo(
  db: Base,
  params: {
    tipo: string;
    payload?: Record<string, unknown>;
    claveIdempotencia?: string | null;
    ejecutarEn?: Date;
    maxIntentos?: number;
  },
): Promise<{ id: string | null; encolado: boolean }> {
  const maxIntentos = Math.max(1, Math.min(10, params.maxIntentos ?? 5));
  const runAt = (params.ejecutarEn ?? new Date()).toISOString();
  const { rows: [r] } = await db.query<{ id: string }>(
    `INSERT INTO jobs(kind, payload, idempotency_key, max_attempts, run_at)
     VALUES($1, $2::jsonb, $3, $4, $5::timestamptz)
     ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
     RETURNING id`,
    [params.tipo, JSON.stringify(params.payload ?? {}), params.claveIdempotencia ?? null, maxIntentos, runAt],
  );
  return { id: r?.id ?? null, encolado: Boolean(r?.id) };
}

/**
 * Toma trabajos listos con `FOR UPDATE SKIP LOCKED`, los ejecuta y aplica espera exponencial al fallar.
 * Al superar `max_attempts` (5 por defecto), el trabajo pasa a estado `fallido`.
 */
export async function procesarColaTrabajos(
  pool: Pool,
  manejadores: Record<string, ManejadorTrabajo>,
  limite = 10,
): Promise<{ procesados: number; completados: number; reintentados: number; fallidos: number }> {
  const client = await pool.connect();
  let tomados: Trabajo[] = [];
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<Trabajo>(
      `UPDATE jobs
          SET status = 'en_proceso',
              attempts = attempts + 1,
              locked_at = now(),
              updated_at = now()
        WHERE id IN (
          SELECT id FROM jobs
           WHERE status = 'pendiente' AND run_at <= now()
           ORDER BY run_at ASC, created_at ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
        )
        RETURNING id, kind AS tipo, payload, status AS estado, attempts AS intentos,
                  max_attempts AS "maxIntentos", last_error AS "ultimoError",
                  run_at::text AS "ejecutarEn", created_at::text AS "creadoEn"`,
      [limite],
    );
    tomados = rows;
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }

  let completados = 0;
  let reintentados = 0;
  let fallidos = 0;

  for (const t of tomados) {
    const fn = manejadores[t.tipo];
    try {
      if (!fn) throw new Error(`Tipo de trabajo no registrado: ${t.tipo}`);
      await fn(t.payload, t);
      await pool.query("UPDATE jobs SET status='completado', last_error=NULL, updated_at=now() WHERE id=$1", [t.id]);
      completados += 1;
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err)).slice(0, 300);
      if (t.intentos >= t.maxIntentos) {
        await pool.query(
          "UPDATE jobs SET status='fallido', last_error=$2, updated_at=now() WHERE id=$1",
          [t.id, msg],
        );
        fallidos += 1;
      } else {
        const esperaSeg = Math.min(3600, Math.pow(2, t.intentos) * 5);
        await pool.query(
          `UPDATE jobs
              SET status='pendiente',
                  last_error=$2,
                  run_at = now() + make_interval(secs => $3),
                  updated_at=now()
            WHERE id=$1`,
          [t.id, msg, esperaSeg],
        );
        reintentados += 1;
      }
    }
  }
  return { procesados: tomados.length, completados, reintentados, fallidos };
}

export async function estadoCola(db: Base) {
  const [{ rows: [cnt] }, { rows: fallidos }] = await Promise.all([
    db.query<{ pendientes: number; enProceso: number; completados: number; fallidos: number }>(
      `SELECT
         count(*) FILTER (WHERE status='pendiente')::int AS pendientes,
         count(*) FILTER (WHERE status='en_proceso')::int AS "enProceso",
         count(*) FILTER (WHERE status='completado')::int AS completados,
         count(*) FILTER (WHERE status='fallido')::int AS fallidos
       FROM jobs`,
    ),
    db.query<Trabajo>(
      `SELECT id, kind AS tipo, payload, status AS estado, attempts AS intentos,
              max_attempts AS "maxIntentos", last_error AS "ultimoError",
              run_at::text AS "ejecutarEn", created_at::text AS "creadoEn"
         FROM jobs WHERE status='fallido' ORDER BY updated_at DESC LIMIT 30`,
    ),
  ]);
  return {
    pendientes: cnt?.pendientes ?? 0,
    enProceso: cnt?.enProceso ?? 0,
    completados: cnt?.completados ?? 0,
    fallidosCount: cnt?.fallidos ?? 0,
    fallidos,
  };
}

export async function reintentarTrabajoFallido(db: Base, id: string) {
  const { rows: [r] } = await db.query<{ id: string }>(
    `UPDATE jobs SET status='pendiente', attempts=0, run_at=now(), last_error=NULL, updated_at=now()
      WHERE id=$1 AND status='fallido' RETURNING id`,
    [id],
  );
  return { reintentado: Boolean(r) };
}

export async function descartarTrabajoFallido(db: Base, id: string) {
  const r = await db.query("DELETE FROM jobs WHERE id=$1 AND status='fallido'", [id]);
  return { descartado: (r.rowCount ?? 0) > 0 };
}

/**
 * Ejecuta `fn` solo si esta instancia logra el bloqueo asesor de líder en PostgreSQL.
 */
export async function ejecutarComoLider<T>(pool: Pool, fn: () => Promise<T>): Promise<{ esLider: boolean; resultado?: T }> {
  const client = await pool.connect();
  let tomado = false;
  try {
    const { rows: [r] } = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(hashtext('qatu_ciclo_lider')) AS ok");
    tomado = Boolean(r?.ok);
    if (!tomado) return { esLider: false };
    const resultado = await fn();
    return { esLider: true, resultado };
  } finally {
    if (tomado) {
      await client.query("SELECT pg_advisory_unlock(hashtext('qatu_ciclo_lider'))").catch(() => {});
    }
    client.release();
  }
}
