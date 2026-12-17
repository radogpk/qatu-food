// 013 · Depura las hojas del Libro de Reclamaciones cuyo plazo de conservación (2 años) ya terminó.
// La base de datos impide borrar una hoja antes de esa fecha. Uso: pnpm run reclamaciones:depurar [-- --simular]
import pg from 'pg';
import { pathToFileURL } from 'node:url';
import { localConnection } from './db.mjs';

export async function depurar(db, simular = false) {
  const { rows } = await db.query(
    `SELECT numero, to_char(conservar_hasta,'YYYY-MM-DD') AS hasta FROM complaints WHERE conservar_hasta < current_date ORDER BY numero`);
  if (!simular && rows.length) await db.query('DELETE FROM complaints WHERE conservar_hasta < current_date');
  const { rows: [pendientes] } = await db.query('SELECT count(*)::int AS n FROM complaints');
  return { simulado: simular, eliminadas: rows.map(r => r.numero), conservadas: pendientes.n };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const db = new pg.Client({ connectionString: localConnection().href });
  await db.connect();
  try { console.log(JSON.stringify(await depurar(db, process.argv.includes('--simular')), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
  finally { await db.end(); }
}
