import assert from 'node:assert/strict';
import test from 'node:test';
import { demoMerchants, importMerchants } from '../../scripts/db.mjs';
import { corte, registrar } from '../../scripts/corte-negocio.mjs';
import { baseTemporal } from './base-temporal.mjs';

test('caja propia por periodo, importación repetida, gastos, retiro y corrección auditable', async () => {
  const base = await baseTemporal();
  try {
    const db = base.pool;
    const client = await db.connect();
    try { await importMerchants(client, await demoMerchants(), true); } finally { client.release(); }
    const mensual = { fecha: '2026-10-31', comercio: 'A', concepto: 'mensualidad', centimos: 9900, referencia: 'recibo-A', detalle: 'Mensualidad de ensayo' };
    await Promise.all([registrar(db, mensual), registrar(db, mensual)]);
    await assert.rejects(registrar(db, {...mensual,centimos: 12000}), /otro movimiento/);
    await registrar(db, { ...mensual, referencia:'costo-1', concepto:'costo_comercio', centimos:2000 });
    await registrar(db, { ...mensual, referencia:'retiro-1', concepto:'retiro_fundador', centimos:1000 });
    await registrar(db, { ...mensual, fecha:'2026-11-01', referencia:'nueva-1', concepto:'renovacion', centimos:9900 });
    const octubre = await corte(db,'2026-10-01','2026-10-31');
    assert.deepEqual(octubre.cajaPlataforma, { ingresosRegistradosCentimos:9900,costosRegistradosCentimos:2000,
      excedenteAntesDelRetiroCentimos:7900, retiroRegistradoCentimos:1000, variacionNetaCentimos:6900 });
    assert.equal(octubre.actividad.productosVendidosCentimos, 0);
    assert.equal(octubre.devengoDelPeriodo.comisionesCentimos, 0);
    assert.equal(octubre.seguimientoComercial.actividadPorSemana.length, 5);
    assert.ok(octubre.seguimientoComercial.actividadPorSemana.every(s => s.comerciosActivos===0));
    const reverso = { fecha:'2026-11-02', referencia:'ajuste-1', revierte:'nueva-1', detalle:'Duplicación identificada en el comprobante de ensayo' };
    await Promise.all([registrar(db, reverso), registrar(db, reverso)]);
    await assert.rejects(registrar(db,{...reverso,referencia:'ajuste-2'}), {code:'23505'});
    await assert.rejects(registrar(db,{...reverso,revierte:'ajuste-1',referencia:'ajuste-3'}), /original/);
    const noviembre = await corte(db,'2026-11-01','2026-11-30');
    assert.equal(noviembre.cajaPlataforma.variacionNetaCentimos,0);
    assert.equal(noviembre.seguimientoComercial.comerciosConRenovacionNetaCobrada,0);
    await assert.rejects(corte(db,'2026-02-30','2026-11-30'), /fecha válida/);
  } finally { await base.close(); }
});
