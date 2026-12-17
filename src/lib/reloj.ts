import { env } from "./entorno.ts";

/** Reloj central de la plataforma; en desarrollo y pruebas permite fijar la hora con QATU_RELOJ_PRUEBA (nunca en producción real). */
export function ahoraLima(): Date {
  if (process.env.NODE_ENV !== "production" || Boolean(process.env.QATU_PRUEBAS_URL)) {
    const fijo = env("RELOJ_PRUEBA");
    if (fijo) {
      const d = new Date(fijo);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return new Date();
}
