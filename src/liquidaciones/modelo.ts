import { MEDIOS_PAGO, type MedioPago } from "../lib/pagos";

export type Linea = {
  referencia: string;
  origen: "directo" | "marketplace";
  medioPago: MedioPago;
  prepagado?: boolean;
  entregadoEn: string;
  productos: number;
  envio: number;
  operador: number;
  comision: number;
  comercio: number;
  plataforma: number;
  /** 027 · Envío que asumió Qatu Food (promoción): ya descontado de `envio` y de `plataforma`. */
  promocion: number;
  promoLocalCentimos?: number;
  promoPlataformaCentimos?: number;
  descuentoSelloCentimos?: number;
  descuentoReferidoCentimos?: number;
  esperado: number;
  rendido: number | null;
  rendidoPor: string | null;
  rendidoEn: string | null;
  ajuste: number | null;
  motivo: string | null;
  ajustadoPor: string | null;
  ajustadoEn: string | null;
  saldo: number;
};

export type Corte = {
  id: string;
  numero: number;
  cerradoPor: string;
  cerradoEn: string;
  lineas: Linea[];
};

export type Periodo = {
  dia: string;
  sede: string;
  nombreSede: string;
  pendientes: Linea[];
  firma: string;
  cortes: Corte[];
  descuentosSoporteCentimos?: number;
};

export function importes(lineas: Linea[]) {
  return lineas.reduce((suma, fila) => ({
    esperado: suma.esperado + fila.esperado,
    comercio: suma.comercio + fila.comercio,
    operador: suma.operador + fila.operador,
    plataforma: suma.plataforma + fila.plataforma,
    promocion: suma.promocion + (fila.promocion ?? 0),
    rendido: suma.rendido + (fila.rendido ?? 0),
    ajuste: suma.ajuste + (fila.ajuste ?? 0),
    saldo: suma.saldo + fila.saldo,
  }), { esperado: 0, comercio: 0, operador: 0, plataforma: 0, promocion: 0, rendido: 0, ajuste: 0, saldo: 0 });
}

export function importesMarketing(lineas: Linea[]) {
  return lineas.reduce((suma, fila) => ({
    promoLocal: suma.promoLocal + (fila.promoLocalCentimos ?? 0),
    promoPlataforma: suma.promoPlataforma + (fila.promoPlataformaCentimos ?? 0),
    sellos: suma.sellos + (fila.descuentoSelloCentimos ?? 0),
    referidos: suma.referidos + (fila.descuentoReferidoCentimos ?? 0),
  }), { promoLocal: 0, promoPlataforma: 0, sellos: 0, referidos: 0 });
}

export function totalesPorMedio(lineas: Linea[]) {
  const base = Object.fromEntries(
    MEDIOS_PAGO.map(m => [m, { cantidad: 0, esperado: 0, rendido: 0, ajuste: 0, saldo: 0 }]),
  ) as Record<MedioPago, { cantidad: number; esperado: number; rendido: number; ajuste: number; saldo: number }>;
  for (const fila of lineas) {
    const medio: MedioPago = fila.medioPago ?? "efectivo";
    const grupo = base[medio];
    grupo.cantidad += 1;
    grupo.esperado += fila.esperado;
    grupo.rendido += fila.rendido ?? 0;
    grupo.ajuste += fila.ajuste ?? 0;
    grupo.saldo += fila.saldo;
  }
  return base;
}

export function diaEnLima(fecha: Date) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(fecha);
  return ["year", "month", "day"].map(tipo => partes.find(p => p.type === tipo)!.value).join("-");
}
