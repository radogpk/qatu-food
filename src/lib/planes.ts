// Planes comerciales de la plataforma (09_Modelo_de_Negocio_Huamanga.md): mensualidad y tasa de comisión
// en la vitrina común, en puntos básicos. El canal directo siempre conserva 0%.
export const TASAS_PLAN = { Libre: 1000, "Básico": 600, Negocio: 400, Profesional: 200 } as const;
export type Plan = keyof typeof TASAS_PLAN;
export const CUOTAS_PLAN: Record<Plan, number> = { Libre: 0, "Básico": 4900, Negocio: 9900, Profesional: 14900 };
export const PLANES = Object.keys(TASAS_PLAN) as Plan[];
export const esPlan = (valor: unknown): valor is Plan => typeof valor === "string" && Object.hasOwn(TASAS_PLAN, valor);
/** Acompañamiento mensual opcional (carta, reporte y seguimiento delegados). */
export const ACOMPANAMIENTO_CENTIMOS = 10000;
/** Activación delegada: cargo único por carga inicial, QR, configuración y capacitación. */
export const ACTIVACION_CENTIMOS = 14900;
