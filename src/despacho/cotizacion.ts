import type { Pool, PoolClient } from "pg";
import { PurchaseError, object, texto } from "../compra-servidor/validacion.ts";
import { leerPunto, tarifaConDistancia, type Desglose, type Punto } from "./distancia.ts";
import { promocionAplicable, type PromocionAplicada } from "./promocion.ts";

type Base = Pool | PoolClient;
type Destino = { zona: string; franja: string; fecha: string; direccion: string; punto?: Punto };
export type Cotizacion = Destino & { carrierId: string; envioCentimos: number; operadorCentimos: number; inicio: string; fin: string; vence: number;
  distanciaM?: number | null; desglose?: Desglose | null;
  // 027 · envioCentimos es lo que paga el comprador; envioListaCentimos - envioCentimos lo asume Qatu Food (promoción).
  envioListaCentimos?: number; promocion?: PromocionAplicada | null };

// La capacidad es común a las sedes de un mismo aliado. Una incidencia después del retiro consume la plaza.
const ocupados = `SELECT count(*)::int FROM delivery_trips t WHERE t.carrier_id=r.carrier_id
  AND t.zone=r.zone AND t.slot=r.slot AND t.service_date=d.fecha
  AND (t.state NOT IN ('cancelado','rechazado','incidencia') OR t.picked_up_at IS NOT NULL)`;
async function opcionesSede(base: Base, sede: string) {
  const q = await base.query(`SELECT r.carrier_id AS "carrierId",r.zone AS zona,r.slot AS franja,
      to_char(d.fecha,'YYYY-MM-DD') AS fecha, to_char(r.starts_at,'HH24:MI') AS inicio,
      to_char(r.cutoff,'HH24:MI') AS fin, r.fee_cents AS "envioCentimos",r.carrier_cents AS "operadorCentimos",
      greatest(0,r.capacity-(${ocupados})) AS disponibles
    FROM delivery_branches b JOIN branches s ON s.id=b.branch_id JOIN merchants m ON m.id=s.merchant_id AND m.published
    JOIN delivery_carriers a ON a.id=b.carrier_id AND a.active AND a.on_shift JOIN delivery_rules r ON r.carrier_id=a.id
    CROSS JOIN generate_series(0,2) AS dias(n)
    CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE 'America/Lima')::date + dias.n AS fecha) d
    WHERE b.branch_id=$1 AND d.fecha+r.cutoff > (now() AT TIME ZONE 'America/Lima')
    ORDER BY d.fecha,r.cutoff,r.zone`,[sede]);
  return q.rows;
}
export async function opcionesEntrega(base: Base,sede: string) {
  return { opciones: (await opcionesSede(base,sede)).map(r => ({
    zona:r.zona,franja:r.franja,fecha:r.fecha,inicio:r.inicio,fin:r.fin,envioCentimos:r.envioCentimos,disponibles:r.disponibles
  })) };
}
export function destinoPublico(q: Cotizacion): Destino {
  return { zona:q.zona,franja:q.franja,fecha:q.fecha,direccion:q.direccion,...(q.punto ? { punto:q.punto } : {}) };
}
export function importesEnvio(productosCentimos: number, cotizacion: Cotizacion | null) {
  const envioCentimos = cotizacion?.envioCentimos ?? 0;
  return { modo: cotizacion ? "delivery" : "recojo", productosCentimos, envioCentimos,
    totalCents: productosCentimos + envioCentimos, entrega: cotizacion ? destinoPublico(cotizacion) : null,
    ...(cotizacion?.desglose ? { envioDetalle: cotizacion.desglose } : {}),
    ...(cotizacion?.promocion ? { envioPromocion: { nombre: cotizacion.promocion.nombre, centimos: cotizacion.promocion.centimos,
      listaCentimos: cotizacion.envioListaCentimos ?? envioCentimos + cotizacion.promocion.centimos } } : {}) };
}
/**
 * Cotiza el envío de una sede. Con `productosCentimos` (compras del comprador) aplica la promoción de envío gratis de la
 * plataforma que corresponda; sin ese dato (despachos de ventas externas del comercio) no hay promoción.
 */
export async function cotizarEntrega(base: Base,sede: string,entrada: unknown,productosCentimos: number | null = null,
  bloquearPromocion = false): Promise<Cotizacion | null> {
  if (entrada == null) return null;
  const data = object(entrada);
  const zona = texto(data.zona,"la zona",80), franja = texto(data.franja,"la franja",80);
  const fecha = texto(data.fecha,"la fecha",10), direccion = texto(data.direccion,"la dirección de entrega",240);
  const punto = leerPunto(data.punto);
  const opcion = (await opcionesSede(base,sede)).find(r=>r.zona===zona && r.franja===franja && r.fecha===fecha);
  if (!opcion) throw new PurchaseError(409,"COBERTURA_NO_DISPONIBLE","Selecciona una zona y una franja disponibles para esta sede.");
  if (!opcion.disponibles) throw new PurchaseError(409,"SIN_CUPO","Se agotó el cupo. Elige otra franja o recojo.");
  const tarifa = await tarifaConDistancia(base,sede,{ carrierId:opcion.carrierId,zona,franja,envioCentimos:opcion.envioCentimos,
    operadorCentimos:opcion.operadorCentimos },punto);
  const promocion = productosCentimos === null ? null :
    await promocionAplicable(base,{ zona,fecha,productosCentimos,envioCentimos:tarifa.envioCentimos },bloquearPromocion);
  return { zona,franja,fecha,direccion,...(punto ? { punto } : {}),carrierId:opcion.carrierId,
    envioCentimos:tarifa.envioCentimos-(promocion?.centimos ?? 0),envioListaCentimos:tarifa.envioCentimos,promocion,
    operadorCentimos:tarifa.operadorCentimos,inicio:opcion.inicio,fin:opcion.fin,vence:Date.now()+600_000,
    distanciaM:tarifa.distanciaM,desglose:tarifa.desglose };
}
export async function reservarEntrega(client: PoolClient,sede: string,q: Cotizacion,productosCentimos: number | null = null) {
  if (q.vence <= Date.now()) throw new PurchaseError(409,"COTIZACION_VENCIDA","Vuelve a cotizar el envío para confirmar.");
  // Serializar admisiones al mismo cupo. La siguiente consulta obtiene una instantánea posterior al bloqueo.
  await client.query(`SELECT 1 FROM delivery_rules r JOIN delivery_carriers a ON a.id=r.carrier_id
    JOIN delivery_branches b ON b.carrier_id=a.id
    WHERE a.id=$1 AND b.branch_id=$2 AND r.zone=$3 AND r.slot=$4 FOR UPDATE OF r FOR SHARE OF a,b`,
    [q.carrierId,sede,q.zona,q.franja]);
  // La promoción se bloquea aquí: dos confirmaciones simultáneas no superan su presupuesto.
  const actual = await cotizarEntrega(client,sede,q,productosCentimos,true);
  if (actual && (actual.inicio!==q.inicio || actual.fin!==q.fin)) {
    throw new PurchaseError(409,"COBERTURA_NO_DISPONIBLE","El horario de reparto cambió. Vuelve a elegir la franja.");
  }
  if (!actual || actual.carrierId !== q.carrierId || actual.envioCentimos !== q.envioCentimos ||
    actual.operadorCentimos !== q.operadorCentimos || (actual.promocion?.id ?? null) !== (q.promocion?.id ?? null)) throw new PurchaseError(409,"TARIFA_CAMBIO","La tarifa cambió. Revisa el envío antes de confirmar.");
}
