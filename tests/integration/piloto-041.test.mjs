import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { analizarSqlMigracion, verificarMigracionesNuevas } from "../../scripts/desplegar.mjs";
import { verificarSaludYCertificado } from "../../scripts/vigilar-oracle.mjs";

test("041 · analizarSqlMigracion y verificarMigracionesNuevas detectan DROP, RENAME y ALTER ... TYPE", () => {
  const segura = analizarSqlMigracion(`
    -- Comentario con DROP TABLE falso
    /* RENAME COLUMN falso */
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS nota TEXT NOT NULL DEFAULT '';
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_nota ON orders(nota);
  `);
  assert.equal(segura.compatible, true);
  assert.deepEqual(segura.hallazgos, []);

  const riesgosa = analizarSqlMigracion(`
    ALTER TABLE orders DROP COLUMN legacy_col;
    ALTER TABLE orders RENAME COLUMN old_col TO new_col;
    ALTER TABLE orders ALTER COLUMN total_cents TYPE bigint;
  `);
  assert.equal(riesgosa.compatible, false);
  assert.deepEqual(
    riesgosa.hallazgos.map(h => h.regla),
    ["DROP", "RENAME", "ALTER ... TYPE"],
  );

  const dir = mkdtempSync(join(tmpdir(), "qatu-mig-041-"));
  try {
    writeFileSync(join(dir, "001-vieja.sql"), "DROP TABLE old_tmp;", "utf8");
    writeFileSync(join(dir, "002-nueva-segura.sql"), "ALTER TABLE orders ADD COLUMN IF NOT EXISTS x int DEFAULT 0;", "utf8");
    writeFileSync(join(dir, "003-nueva-drop.sql"), "ALTER TABLE orders DROP COLUMN x;", "utf8");
    const { advertencias } = verificarMigracionesNuevas(dir, ["001-vieja.sql"]);
    assert.equal(advertencias.length, 1);
    assert.equal(advertencias[0].archivo, "003-nueva-drop.sql");
    assert.equal(advertencias[0].regla, "DROP");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("041 · vigilar-oracle reporta ok cuando /api/v1/salud/lista responde 200 y alerta en 503", async () => {
  let estado = 200;
  const server = http.createServer((req, res) => {
    if (req.url === "/api/v1/salud/lista") {
      res.writeHead(estado, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: estado === 200 }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  try {
    const okRes = await verificarSaludYCertificado(`http://127.0.0.1:${port}`);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.salud.status, 200);

    estado = 503;
    const failRes = await verificarSaludYCertificado(`http://127.0.0.1:${port}`);
    assert.equal(failRes.ok, false);
    assert.equal(failRes.salud.status, 503);
  } finally {
    server.closeAllConnections?.();
    await new Promise(r => server.close());
  }
});
