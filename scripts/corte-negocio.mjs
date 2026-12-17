import pg from 'pg';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { localConnection } from './db.mjs';

const ingresos = ['alta', 'mensualidad', 'renovacion', 'web', 'soporte', 'comision_cobrada', 'despacho_cobrado', 'envio_paqueteria'];
// 027 · promocion_envio: envío gratis que asume la plataforma (se registra solo al cerrar cada liquidación).
const costos = ['incentivo', 'costo_comercio', 'costo_reparto', 'gasto_comun', 'promocion_envio'];
const conceptos = [...ingresos, ...costos, 'retiro_fundador'];

function fechaISO(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor ?? '') ||
      new Date(valor + 'T12:00:00Z').toJSON()?.slice(0, 10) !== valor) {
    throw new Error('Indica una fecha válida con formato AAAA-MM-DD.');
  }
  return valor;
}

function texto(valor, max, campo) {
  if (typeof valor !== 'string' || !valor.trim() || valor.trim().length > max) throw new Error('Revisa ' + campo + '.');
  return valor.trim();
}

export async function registrar(db, datos) {
  const ref = texto(datos.referencia, 100, 'la referencia del comprobante');
  const fecha = fechaISO(datos.fecha);
  const detalle = texto(datos.detalle, 240, 'el detalle');
  const revierte = datos.revierte ? texto(datos.revierte, 100, 'la referencia original') : null;
  let comercio = datos.comercio ?? null;
  let concepto = datos.concepto;
  let centimos = Number(datos.centimos);
  if (revierte) {
    if (comercio || concepto || datos.centimos != null) throw new Error('La corrección hereda comercio, concepto e importe del original.');
    const { rows: [original] } = await db.query("SELECT *, to_char(fecha,'YYYY-MM-DD') AS dia FROM caja_plataforma WHERE referencia=$1", [revierte]);
    if (!original || original.revierte || ref === revierte || fecha < original.dia) {
      throw new Error('La corrección necesita un original previo sin revertir otra referencia.');
    }
    ({ comercio, concepto, centimos } = original);
  }
  if (!conceptos.includes(concepto) || !Number.isSafeInteger(centimos) || centimos <= 0 || centimos > 2147483647) {
    throw new Error('Indica concepto permitido e importe positivo en céntimos.');
  }
  // El servicio Envíos (027) no pertenece a un comercio.
  if (ingresos.includes(concepto) && concepto !== 'envio_paqueteria' && !comercio) throw new Error('Identifica el comercio para registrar este ingreso.');
  const valores = [ref, fecha, comercio, concepto, centimos, revierte, detalle];
  // Un reintento con la misma referencia solo es válido si coincide el comprobante completo.
  const { rows } = await db.query(`
    INSERT INTO caja_plataforma (referencia,fecha,comercio,concepto,centimos,revierte,detalle)
    VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (referencia) DO UPDATE SET referencia=EXCLUDED.referencia
    WHERE (caja_plataforma.fecha,caja_plataforma.comercio,caja_plataforma.concepto,caja_plataforma.centimos,caja_plataforma.revierte,caja_plataforma.detalle)
      IS NOT DISTINCT FROM (EXCLUDED.fecha,EXCLUDED.comercio,EXCLUDED.concepto,EXCLUDED.centimos,EXCLUDED.revierte,EXCLUDED.detalle)
    RETURNING referencia`, valores);
  if (!rows.length) throw new Error('Esa referencia ya identifica otro movimiento.');
  return { referencia: ref, fecha, concepto, centimos, revierte };
}

export async function corte(db, desde, hasta) {
  fechaISO(desde); fechaISO(hasta);
  if (desde > hasta) throw new Error('El fin del periodo debe ser igual o posterior al inicio.');
  const args = [desde, hasta];
  const { rows: cajas } = await db.query(`
    SELECT concepto, sum(CASE WHEN revierte IS NULL THEN centimos ELSE -centimos END)::bigint AS total
    FROM caja_plataforma WHERE fecha BETWEEN $1::date AND $2::date GROUP BY concepto`, args);
  // Los recojos completados devengan en ledger. Las entregas completadas tienen su propia vista.
  const { rows: [recojo] } = await db.query(`
    SELECT count(*)::int AS pedidos, coalesce(sum(l.amount_cents),0)::bigint AS venta,
      coalesce(sum(c.amount_cents),0)::bigint AS comision
    FROM ledger l JOIN orders o ON o.id=l.order_id
    LEFT JOIN ledger c ON c.order_id=l.order_id AND c.kind='comision'
    WHERE l.kind='pago' AND o.status='recogido'
    AND l.created_at >= ($1::date::timestamp AT TIME ZONE 'America/Lima')
    AND l.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'America/Lima')`, args);
  const { rows: [viajes] } = await db.query(`
    SELECT count(*)::int AS pedidos, coalesce(sum(productos_centimos),0) AS venta,
      coalesce(sum(comision_centimos),0) AS comision, coalesce(sum(envio_centimos-operador_centimos),0) AS despacho,
      coalesce(sum(operador_centimos),0) AS operador
    FROM entregas_para_liquidar
    WHERE entregado_en >= ($1::date::timestamp AT TIME ZONE 'America/Lima')
    AND entregado_en < (($2::date + 1)::timestamp AT TIME ZONE 'America/Lima')`, args);
  const { rows: semanas } = await db.query(`
    WITH semanas AS (SELECT generate_series(date_trunc('week',$1::date::timestamp),$2::date::timestamp,interval '7 days')::date AS lunes),
    completados AS (
      SELECT o.branch_id, (l.created_at AT TIME ZONE 'America/Lima')::date AS dia
      FROM orders o JOIN ledger l ON l.order_id=o.id AND l.kind='pago' WHERE o.status='recogido'
      UNION ALL
      SELECT sede, (entregado_en AT TIME ZONE 'America/Lima')::date FROM entregas_para_liquidar
    )
    SELECT to_char(s.lunes,'YYYY-MM-DD') AS lunes, count(b.id)::int AS pedidos,
      count(DISTINCT b.merchant_id)::int AS "comerciosActivos"
    FROM semanas s LEFT JOIN completados p ON p.dia BETWEEN greatest(s.lunes,$1::date) AND least(s.lunes+6,$2::date)
    LEFT JOIN branches b ON b.id=p.branch_id GROUP BY s.lunes ORDER BY s.lunes`, args);
  const { rows: [renovacion] } = await db.query(`
    SELECT count(*)::int AS comercios FROM (
      SELECT comercio FROM caja_plataforma WHERE concepto='renovacion' AND fecha BETWEEN $1::date AND $2::date
      GROUP BY comercio HAVING sum(CASE WHEN revierte IS NULL THEN centimos ELSE -centimos END)>0
    ) AS cobradas`, args);
  const caja = Object.fromEntries(conceptos.map(clave => [clave, 0]));
  for (const fila of cajas) caja[fila.concepto] = Number(fila.total);
  const sumar = claves => claves.reduce((total, clave) => total + caja[clave], 0);
  const cobrado = sumar(ingresos);
  const egresos = sumar(costos);
  return {
    desde, hasta, moneda: 'PEN', unidad: 'céntimos', entorno: 'Instalación local de ensayo',
    actividad: { recojos: recojo.pedidos, entregas: viajes.pedidos,
      productosVendidosCentimos: Number(recojo.venta) + Number(viajes.venta), servicioDelOperadorCentimos: Number(viajes.operador) },
    seguimientoComercial: { actividadPorSemana: semanas, comerciosConRenovacionNetaCobrada: renovacion.comercios },
    devengoDelPeriodo: { comisionesCentimos: Number(recojo.comision) + Number(viajes.comision), retencionEnviosCentimos: Number(viajes.despacho) },
    cajaPorConcepto: caja,
    cajaPlataforma: { ingresosRegistradosCentimos: cobrado, costosRegistradosCentimos: egresos,
      excedenteAntesDelRetiroCentimos: cobrado - egresos, retiroRegistradoCentimos: caja.retiro_fundador,
      variacionNetaCentimos: cobrado - egresos - caja.retiro_fundador },
  };
}

async function main() {
  const [accion, ...args] = process.argv.slice(2);
  const nombres = ['referencia','fecha','comercio','concepto','centimos','revierte','detalle','desde','hasta'];
  const { values } = parseArgs({ args, options: Object.fromEntries(nombres.map(k => [k,{type:'string'}])) });
  const db = new pg.Client({ connectionString: localConnection().href });
  await db.connect();
  try {
    if (accion === 'registrar') console.log(JSON.stringify(await registrar(db, values), null, 2));
    else if (accion === 'corte') {
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const resultado = await corte(db, values.desde, values.hasta);
      await db.query('COMMIT');
      console.log(JSON.stringify(resultado, null, 2));
    } else throw new Error('Usa registrar o corte. Consulta sdd/operacion/caja-de-la-plataforma.md.');
  } finally { await db.end(); }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { console.error(error.code === '23505' ? 'El movimiento original ya tiene una corrección.' : error.message); process.exitCode = 1; });
}
