// Cómputo de días hábiles (lunes a viernes sin feriados) sobre fechas civiles AAAA-MM-DD, sin zona horaria.

const aFecha = (dia: string) => new Date(dia + "T12:00:00Z");
const aTexto = (fecha: Date) => fecha.toISOString().slice(0, 10);

export function esHabil(dia: string, feriados: ReadonlySet<string>) {
  const semana = aFecha(dia).getUTCDay();
  return semana !== 0 && semana !== 6 && !feriados.has(dia);
}

/** Fecha en que vence un plazo de `n` días hábiles contados desde el día siguiente a `desde`. */
export function sumarDiasHabiles(desde: string, n: number, feriados: ReadonlySet<string>) {
  const fecha = aFecha(desde);
  let contados = 0;
  while (contados < n) {
    fecha.setUTCDate(fecha.getUTCDate() + 1);
    if (esHabil(aTexto(fecha), feriados)) contados += 1;
  }
  return aTexto(fecha);
}

/** Días hábiles que quedan desde `hoy` (excluido) hasta `vence` (incluido); negativo si ya venció. */
export function diasHabilesRestantes(hoy: string, vence: string, feriados: ReadonlySet<string>) {
  if (hoy === vence) return 0;
  const adelante = hoy < vence;
  const [a, b] = adelante ? [hoy, vence] : [vence, hoy];
  const fecha = aFecha(a);
  let n = 0;
  while (aTexto(fecha) < b) {
    fecha.setUTCDate(fecha.getUTCDate() + 1);
    if (esHabil(aTexto(fecha), feriados)) n += 1;
  }
  return adelante ? n : -n;
}

export const diaLima = (fecha = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
