export interface DiaHorario {
  dia: number;
  abierta: boolean;
  apertura: string;
  cierre: string;
}

export interface ConfiguracionAtencion {
  horarios: DiaHorario[];
  pedidosPausados: boolean;
  deliveryPausado: boolean;
  motivoPausa: string;
}

export interface EstadoAtencion extends ConfiguracionAtencion {
  abierta: boolean;
  abiertaPorHorario: boolean;
  horarioHoy: DiaHorario;
  mensaje: string;
}

export const NOMBRES_DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;

export const HORARIO_SIEMPRE_ABIERTO: DiaHorario[] = Array.from({ length: 7 }, (_, dia) => ({
  dia,
  abierta: true,
  apertura: "00:00",
  cierre: "23:59",
}));

const PATRON_HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DIAS_EN: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function aMinutos(hora: string): number {
  const match = PATRON_HORA.exec(hora);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function horaLima(fecha: Date = new Date()): { dia: number; minutos: number } {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Lima",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(fecha);
  const mapa = Object.fromEntries(partes.map(p => [p.type, p.value]));
  const dia = DIAS_EN[mapa.weekday] ?? 0;
  const rawHora = mapa.hour === "24" ? 0 : Number(mapa.hour);
  const minuto = Number(mapa.minute);
  return { dia, minutos: rawHora * 60 + minuto };
}

export function validarHorarios(
  entrada: unknown,
  crearError: (mensaje: string) => Error = mensaje => new Error(mensaje),
): DiaHorario[] {
  if (!Array.isArray(entrada) || entrada.length !== 7) {
    throw crearError("Indica el horario para los 7 días de la semana.");
  }
  const vistos = new Set<number>();
  const dias = entrada.map(item => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw crearError("Revisa el formato de cada día del horario.");
    }
    const registro = item as Record<string, unknown>;
    const dia = registro.dia;
    if (typeof dia !== "number" || !Number.isInteger(dia) || dia < 0 || dia > 6 || vistos.has(dia)) {
      throw crearError("Incluye cada día de domingo (0) a sábado (6) sin repetir.");
    }
    vistos.add(dia);
    if (typeof registro.abierta !== "boolean") {
      throw crearError(`Indica si atiende el día ${NOMBRES_DIA[dia]}.`);
    }
    if (typeof registro.apertura !== "string" || !PATRON_HORA.test(registro.apertura)) {
      throw crearError(`Usa el formato HH:MM para la apertura del día ${NOMBRES_DIA[dia]}.`);
    }
    if (typeof registro.cierre !== "string" || !PATRON_HORA.test(registro.cierre)) {
      throw crearError(`Usa el formato HH:MM para el cierre del día ${NOMBRES_DIA[dia]}.`);
    }
    if (aMinutos(registro.apertura) >= aMinutos(registro.cierre)) {
      throw crearError(`En ${NOMBRES_DIA[dia]}, la hora de apertura debe ser anterior al cierre.`);
    }
    return {
      dia,
      abierta: registro.abierta,
      apertura: registro.apertura,
      cierre: registro.cierre,
    };
  });
  return dias.sort((a, b) => a.dia - b.dia);
}

export function validarMotivoPausa(
  entrada: unknown,
  crearError: (mensaje: string) => Error = mensaje => new Error(mensaje),
): string {
  if (typeof entrada !== "string") {
    throw crearError("Escribe un motivo de pausa válido.");
  }
  const limpio = entrada.trim();
  if (limpio.length > 160) {
    throw crearError("El motivo de pausa admite como máximo 160 caracteres.");
  }
  return limpio;
}

export function estadoAtencionSede(
  datos: {
    horarios?: DiaHorario[] | null;
    pedidosPausados?: boolean;
    deliveryPausado?: boolean;
    motivoPausa?: string | null;
  },
  fecha: Date = new Date(),
): EstadoAtencion {
  const horarios = Array.isArray(datos.horarios) && datos.horarios.length === 7
    ? datos.horarios
    : HORARIO_SIEMPRE_ABIERTO;
  const pedidosPausados = datos.pedidosPausados === true;
  const deliveryPausado = datos.deliveryPausado === true;
  const motivoPausa = (datos.motivoPausa ?? "").trim();
  const { dia, minutos } = horaLima(fecha);
  const horarioHoy = horarios.find(d => d.dia === dia) ?? HORARIO_SIEMPRE_ABIERTO[dia];
  const minApertura = aMinutos(horarioHoy.apertura);
  const minCierre = aMinutos(horarioHoy.cierre);
  const abiertaPorHorario = horarioHoy.abierta &&
    minutos >= minApertura &&
    (horarioHoy.cierre === "23:59" ? minutos <= minCierre : minutos < minCierre);
  const abierta = abiertaPorHorario && !pedidosPausados;

  let mensaje = "";
  if (pedidosPausados) {
    mensaje = motivoPausa
      ? `Pedidos pausados: ${motivoPausa}`
      : "La sede pausó temporalmente los pedidos nuevos.";
  } else if (!abiertaPorHorario) {
    mensaje = horarioHoy.abierta
      ? `Cerrado ahora · atiende hoy de ${horarioHoy.apertura} a ${horarioHoy.cierre}.`
      : "Hoy la sede no atiende según su horario.";
  } else if (deliveryPausado) {
    mensaje = motivoPausa
      ? `Solo recojo en local · delivery pausado: ${motivoPausa}`
      : "Solo recojo en local · el delivery está pausado temporalmente.";
  }

  return {
    horarios,
    pedidosPausados,
    deliveryPausado,
    motivoPausa,
    abierta,
    abiertaPorHorario,
    horarioHoy,
    mensaje,
  };
}
