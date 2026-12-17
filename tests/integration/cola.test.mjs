import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";

const {
  encolarTrabajo,
  estadoCola,
  procesarColaTrabajos,
  reintentarTrabajoFallido,
  descartarTrabajoFallido,
  ejecutarComoLider,
} = await import("../../src/cola/cola.ts");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

after(async () => {
  await pool.end();
});

test("035 AC-04 · Cola con reintentos exponenciales, fallo al 5.º intento y reintento desde Admin", async () => {
  const clave = `job-falla-${Date.now()}`;
  const { id } = await encolarTrabajo(pool, {
    tipo: "tarea_inestable",
    payload: { demo: true },
    claveIdempotencia: clave,
    maxIntentos: 5,
  });
  assert.ok(id);

  // Idempotencia: misma clave no duplica
  const dup = await encolarTrabajo(pool, { tipo: "tarea_inestable", claveIdempotencia: clave });
  assert.equal(dup.encolado, false);

  let llamadas = 0;
  let debeFallar = true;
  const handlers = {
    tarea_inestable: async () => {
      llamadas += 1;
      if (debeFallar) throw new Error("Fallo transitorio simulado");
    },
  };

  for (let i = 0; i < 5; i += 1) {
    await pool.query("UPDATE jobs SET run_at=now() - interval '1 second' WHERE id=$1", [id]);
    await procesarColaTrabajos(pool, handlers, 5);
  }
  assert.equal(llamadas, 5);

  const est = await estadoCola(pool);
  const fallido = est.fallidos.find(f => f.id === id);
  assert.ok(fallido, "Debe pasar a fallidos al 5.º intento");
  assert.equal(fallido.intentos, 5);

  // Reintentar desde Admin y completar
  debeFallar = false;
  await reintentarTrabajoFallido(pool, id);
  await procesarColaTrabajos(pool, handlers, 5);
  const { rows: [fin] } = await pool.query("SELECT status FROM jobs WHERE id=$1", [id]);
  assert.equal(fin.status, "completado");

  // Descartar trabajo fallido
  const { id: id2 } = await encolarTrabajo(pool, { tipo: "tarea_inestable", maxIntentos: 1 });
  debeFallar = true;
  await procesarColaTrabajos(pool, handlers, 5);
  const desc = await descartarTrabajoFallido(pool, id2);
  assert.equal(desc.descartado, true);
});

test("035 AC-03 · Líder único con pg_try_advisory_lock entre dos corredores concurrentes", async () => {
  let ejecuciones = 0;
  const [a, b] = await Promise.all([
    ejecutarComoLider(pool, async () => {
      ejecuciones += 1;
      await new Promise(r => setTimeout(r, 120));
      return "A";
    }),
    ejecutarComoLider(pool, async () => {
      ejecuciones += 1;
      await new Promise(r => setTimeout(r, 120));
      return "B";
    }),
  ]);
  assert.equal(ejecuciones, 1, "Solo una instancia debe ser líder simultáneamente");
  assert.equal([a.esLider, b.esLider].filter(Boolean).length, 1);
});
