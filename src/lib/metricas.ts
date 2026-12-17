import type { Pool } from "pg";

type Contadores = {
  peticiones: Map<string, number>;
  latenciasMs: number[];
  erroresSaturacion: number;
};

const g = globalThis as typeof globalThis & { qatuMetricas?: Contadores };
function estado(): Contadores {
  if (!g.qatuMetricas) {
    g.qatuMetricas = { peticiones: new Map(), latenciasMs: [], erroresSaturacion: 0 };
  }
  return g.qatuMetricas;
}

export function registrarErrorSaturacion() {
  const m = estado();
  m.erroresSaturacion = (m.erroresSaturacion ?? 0) + 1;
}

export function registrarPeticionMetrica(ruta: string, codigoEstado: number, ms: number) {
  const m = estado();
  const clave = `${ruta}|${codigoEstado}`;
  m.peticiones.set(clave, (m.peticiones.get(clave) ?? 0) + 1);
  m.latenciasMs.push(ms);
  if (m.latenciasMs.length > 2000) m.latenciasMs.shift();
}

function percentil(lista: number[], p: number): number {
  if (!lista.length) return 0;
  const ord = [...lista].sort((a, b) => a - b);
  const idx = Math.min(ord.length - 1, Math.floor((ord.length - 1) * p));
  return Number(ord[idx].toFixed(2));
}

export async function exportarPrometheus(pool: Pool): Promise<string> {
  const m = estado();
  const lineas: string[] = [
    "# HELP qatu_http_requests_total Total de peticiones HTTP por ruta y estado",
    "# TYPE qatu_http_requests_total counter",
  ];
  for (const [clave, valor] of m.peticiones.entries()) {
    const [ruta, st] = clave.split("|");
    lineas.push(`qatu_http_requests_total{ruta="${ruta}",estado="${st}"} ${valor}`);
  }
  lineas.push("# HELP qatu_http_duration_ms_p50 Latencia p50 en ms");
  lineas.push("# TYPE qatu_http_duration_ms_p50 gauge");
  lineas.push(`qatu_http_duration_ms_p50 ${percentil(m.latenciasMs, 0.5)}`);
  lineas.push("# HELP qatu_http_duration_ms_p95 Latencia p95 en ms");
  lineas.push("# TYPE qatu_http_duration_ms_p95 gauge");
  lineas.push(`qatu_http_duration_ms_p95 ${percentil(m.latenciasMs, 0.95)}`);

  const [{ rows: pedidos }, { rows: cola }, { rows: [ofertas] }] = await Promise.all([
    pool.query<{ status: string; n: number }>("SELECT status, count(*)::int AS n FROM orders GROUP BY status"),
    pool.query<{ status: string; n: number }>("SELECT status, count(*)::int AS n FROM jobs GROUP BY status"),
    pool.query<{ n: number }>("SELECT count(*)::int AS n FROM delivery_offers WHERE state='vencida'"),
  ]);

  lineas.push("# HELP qatu_orders_total Pedidos por estado");
  lineas.push("# TYPE qatu_orders_total gauge");
  for (const p of pedidos) lineas.push(`qatu_orders_total{estado="${p.status}"} ${p.n}`);

  lineas.push("# HELP qatu_jobs_total Trabajos en cola por estado");
  lineas.push("# TYPE qatu_jobs_total gauge");
  for (const j of cola) lineas.push(`qatu_jobs_total{estado="${j.status}"} ${j.n}`);

  lineas.push("# HELP qatu_offers_expired_total Ofertas vencidas acumuladas");
  lineas.push("# TYPE qatu_offers_expired_total gauge");
  lineas.push(`qatu_offers_expired_total ${ofertas?.n ?? 0}`);

  lineas.push("# HELP qatu_db_pool_total Conexiones en el pool de PostgreSQL");
  lineas.push("# TYPE qatu_db_pool_total gauge");
  lineas.push(`qatu_db_pool_total ${pool.totalCount}`);
  lineas.push(`qatu_db_pool_idle ${pool.idleCount}`);
  lineas.push(`qatu_db_pool_waiting ${pool.waitingCount}`);
  lineas.push("# HELP qatu_saturation_errors_total Errores al evaluar saturación post-commit");
  lineas.push("# TYPE qatu_saturation_errors_total counter");
  lineas.push(`qatu_saturation_errors_total ${m.erroresSaturacion ?? 0}`);

  return lineas.join("\n") + "\n";
}
