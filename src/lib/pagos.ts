export const MEDIOS_PAGO = ["efectivo", "yape", "plin"] as const;
export type MedioPago = (typeof MEDIOS_PAGO)[number];

export const ETIQUETA_MEDIO_PAGO: Record<MedioPago, string> = {
  efectivo: "Efectivo",
  yape: "Yape",
  plin: "Plin",
};

export function esMedioPago(valor: unknown): valor is MedioPago {
  return typeof valor === "string" && (MEDIOS_PAGO as readonly string[]).includes(valor);
}

export function normalizarMediosPago(lista: unknown): MedioPago[] | null {
  if (!Array.isArray(lista)) return null;
  const elegidos = new Set<MedioPago>();
  for (const item of lista) {
    if (!esMedioPago(item)) return null;
    elegidos.add(item);
  }
  const ordenados = MEDIOS_PAGO.filter((m) => elegidos.has(m));
  return ordenados.length ? ordenados : null;
}

export function calcularVuelto(totalCentimos: number, pagaConCentimos: number | null): number | null {
  if (pagaConCentimos === null) return null;
  return pagaConCentimos - totalCentimos;
}

export function formatearSoles(centimos: number): string {
  return "S/ " + (centimos / 100).toFixed(2);
}

export function describirPago(medioPago: MedioPago, pagaConCentimos: number | null, totalCentimos: number): string {
  const etiqueta = ETIQUETA_MEDIO_PAGO[medioPago];
  if (medioPago !== "efectivo" || pagaConCentimos === null) return etiqueta;
  const vuelto = Math.max(0, pagaConCentimos - totalCentimos);
  return `${etiqueta} · Paga con ${formatearSoles(pagaConCentimos)} · Vuelto ${formatearSoles(vuelto)}`;
}
