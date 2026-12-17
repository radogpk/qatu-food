import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { HORARIO_SIEMPRE_ABIERTO, horaLima, type DiaHorario } from "../lib/horarios.ts";
import { ahoraLima } from "../lib/reloj.ts";

export type FranjaProgramada = {
  inicioIso: string;
  fecha: string;
  hora: string;
  etiquetaDia: string;
  ocupados: number;
  capacidad: number;
  disponible: boolean;
};

export function calcularPreparacionMin(params: {
  basePrepMin: number;
  productPreps?: Array<number | null | undefined>;
  busyExtraMin?: number;
  autoBusyExtraMin?: number;
  orderExtraMin?: number;
}): number {
  const validos = (params.productPreps ?? []).filter((n): n is number => typeof n === "number" && n >= 5);
  const mayorPlato = validos.length ? Math.max(...validos) : 0;
  const base = Math.max(params.basePrepMin || 20, mayorPlato);
  const suma = base + (params.busyExtraMin ?? 0) + (params.autoBusyExtraMin ?? 0) + (params.orderExtraMin ?? 0);
  return Math.min(90, Math.max(5, suma));
}

export function calcularRangoEta(params: {
  prepMin: number;
  rutaLocalClienteMin?: number;
  llegadaRepartidorMin?: number;
  entregaMin?: number;
  ahora?: Date;
}) {
  const ahora = params.ahora ?? ahoraLima();
  const prep = Math.max(5, params.prepMin);
  const llegada = Math.max(0, params.llegadaRepartidorMin ?? 0);
  const ruta = Math.max(0, params.rutaLocalClienteMin ?? 0);
  const entrega = params.entregaMin ?? 3;
  const total = Math.max(prep, llegada) + ruta + entrega;
  const minMin = Math.max(5, Math.floor(total / 5) * 5);
  const maxMin = minMin + 10;
  return {
    minMin,
    maxMin,
    rangoTexto: `${minMin}–${maxMin} min`,
    etaMinAt: new Date(ahora.getTime() + minMin * 60_000),
    etaMaxAt: new Date(ahora.getTime() + maxMin * 60_000),
  };
}

export function fechaLimaStr(d: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const m = Object.fromEntries(partes.map(p => [p.type, p.value]));
  return `${m.year}-${m.month}-${m.day}`;
}

export function horaLimaStr(d: Date): string {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Lima",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const m = Object.fromEntries(partes.map(p => [p.type, p.value]));
  const h = m.hour === "24" ? "00" : m.hour;
  return `${h}:${m.minute}`;
}

function aMin(hhmm: string): number {
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

export async function horarioDelDia(
  db: Pool | PoolClient,
  branchId: string,
  fechaStr: string,
): Promise<{ abierta: boolean; apertura: string; cierre: string; especial: boolean; etiqueta: string }> {
  const { rows: [esp] } = await db.query<{
    closed: boolean; open_time: string | null; close_time: string | null; label: string;
  }>(
    `SELECT closed, open_time::text, close_time::text, label
       FROM branch_special_dates WHERE branch_id=$1 AND special_date=$2::date`,
    [branchId, fechaStr],
  );
  if (esp) {
    return {
      abierta: !esp.closed,
      apertura: (esp.open_time ?? "09:00").slice(0, 5),
      cierre: (esp.close_time ?? "22:00").slice(0, 5),
      especial: true,
      etiqueta: esp.label || "Horario especial",
    };
  }
  const { rows: [b] } = await db.query<{ schedule: DiaHorario[] | null }>(
    "SELECT schedule FROM branches WHERE id=$1",
    [branchId],
  );
  const lista = Array.isArray(b?.schedule) && b.schedule.length === 7 ? b.schedule : HORARIO_SIEMPRE_ABIERTO;
  const diaSem = horaLima(new Date(`${fechaStr}T12:00:00-05:00`)).dia;
  const dia = lista.find(d => d.dia === diaSem) ?? HORARIO_SIEMPRE_ABIERTO[diaSem];
  return {
    abierta: Boolean(dia.abierta),
    apertura: dia.apertura.slice(0, 5),
    cierre: dia.cierre.slice(0, 5),
    especial: false,
    etiqueta: "",
  };
}

export async function listarFranjasProgramadas(
  db: Pool | PoolClient,
  branchId: string,
  prepMin = 20,
  rutaMin = 10,
  ahora = ahoraLima(),
): Promise<{ slotCapacity: number; franjas: FranjaProgramada[] }> {
  const { rows: [b] } = await db.query<{ slot_capacity: number }>(
    "SELECT slot_capacity FROM branches WHERE id=$1",
    [branchId],
  );
  const slotCapacity = b?.slot_capacity ?? 4;
  const minInicioMs = ahora.getTime() + (Math.max(5, prepMin) + Math.max(0, rutaMin) + 15) * 60_000;

  const { rows: ocupacionRows } = await db.query<{ slot: string; n: number }>(
    `SELECT to_char(scheduled_for AT TIME ZONE 'America/Lima', 'YYYY-MM-DD"T"HH24:MI') AS slot,
            count(*)::int AS n
       FROM orders
      WHERE branch_id=$1 AND scheduled_for IS NOT NULL AND status NOT IN ('cancelado','rechazado')
        AND scheduled_for >= $2::timestamptz
      GROUP BY 1`,
    [branchId, ahora.toISOString()],
  );
  const mapaOcupados = new Map(ocupacionRows.map(r => [r.slot, r.n]));

  const hoyStr = fechaLimaStr(ahora);
  const franjas: FranjaProgramada[] = [];

  for (let offset = 0; offset < 3; offset += 1) {
    const baseDia = new Date(new Date(`${hoyStr}T12:00:00-05:00`).getTime() + offset * 86_400_000);
    const fechaStr = fechaLimaStr(baseDia);
    const h = await horarioDelDia(db, branchId, fechaStr);
    if (!h.abierta) continue;

    const etiquetaDia = offset === 0 ? "Hoy" : offset === 1 ? "Mañana" : "Pasado mañana";
    const inicioMin = Math.ceil(aMin(h.apertura) / 15) * 15;
    const finMin = aMin(h.cierre) - 15;
    for (let m = inicioMin; m <= finMin; m += 15) {
      const hh = String(Math.floor(m / 60)).padStart(2, "0");
      const mm = String(m % 60).padStart(2, "0");
      const hora = `${hh}:${mm}`;
      const inicioIso = `${fechaStr}T${hora}:00-05:00`;
      const ts = new Date(inicioIso).getTime();
      if (ts < minInicioMs) continue;
      const clave = `${fechaStr}T${hora}`;
      const ocupados = mapaOcupados.get(clave) ?? 0;
      franjas.push({
        inicioIso,
        fecha: fechaStr,
        hora,
        etiquetaDia,
        ocupados,
        capacidad: slotCapacity,
        disponible: ocupados < slotCapacity,
      });
    }
  }
  return { slotCapacity, franjas };
}

export async function reservarFranjaProgramada(
  client: PoolClient,
  params: {
    branchId: string;
    programadoParaIso: string;
    prepMin: number;
    rutaMin: number;
    ahora?: Date;
  },
): Promise<{ scheduledFor: Date; releaseAt: Date }> {
  const ahora = params.ahora ?? ahoraLima();
  const scheduledFor = new Date(params.programadoParaIso);
  if (Number.isNaN(scheduledFor.getTime())) {
    throw new PurchaseError(400, "FRANJA_INVALIDA", "La hora programada no es válida.");
  }
  const horaStr = horaLimaStr(scheduledFor);
  const mm = Number(horaStr.split(":")[1]);
  if (
    !Number.isFinite(mm) ||
    mm % 15 !== 0 ||
    scheduledFor.getUTCSeconds() !== 0 ||
    scheduledFor.getUTCMilliseconds() !== 0
  ) {
    throw new PurchaseError(400, "FRANJA_INVALIDA", "Las franjas programadas deben alinearse a intervalos de 15 minutos.");
  }
  const minMs = ahora.getTime() + (params.prepMin + params.rutaMin + 15) * 60_000;
  if (scheduledFor.getTime() < minMs - 60_000) {
    throw new PurchaseError(409, "FRANJA_NO_DISPONIBLE", "Esa franja ya no cumple con el tiempo mínimo de preparación.");
  }
  const fechaStr = fechaLimaStr(scheduledFor);
  const hoyStr = fechaLimaStr(ahora);
  const maxDia = new Date(new Date(`${hoyStr}T12:00:00-05:00`).getTime() + 2 * 86_400_000);
  if (fechaStr < hoyStr || fechaStr > fechaLimaStr(maxDia)) {
    throw new PurchaseError(400, "FRANJA_FUERA_RANGO", "Solo puedes programar para hoy y los 2 días siguientes.");
  }
  const h = await horarioDelDia(client, params.branchId, fechaStr);
  if (!h.abierta || aMin(horaStr) < aMin(h.apertura) || aMin(horaStr) > aMin(h.cierre) - 15) {
    throw new PurchaseError(409, "FRANJA_CERRADA", "La sede no atiende en ese horario.");
  }

  // Bloqueo asesor por sede y franja para impedir sobreventa concurrente de la capacidad.
  const claveSlot = `${params.branchId}:${fechaStr}T${horaStr}`;
  await client.query("SELECT pg_advisory_xact_lock(hashtext('slot:' || $1))", [claveSlot]);

  const { rows: [b] } = await client.query<{ slot_capacity: number }>(
    "SELECT slot_capacity FROM branches WHERE id=$1",
    [params.branchId],
  );
  const capacidad = b?.slot_capacity ?? 4;
  const { rows: [cnt] } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM orders
      WHERE branch_id=$1 AND scheduled_for=$2::timestamptz AND status NOT IN ('cancelado','rechazado')`,
    [params.branchId, scheduledFor.toISOString()],
  );
  if ((cnt?.n ?? 0) >= capacidad) {
    throw new PurchaseError(409, "FRANJA_LLENA", "Esa franja horaria ya alcanzó su límite de pedidos programados. Elige otra.");
  }

  const anticipoMin = params.prepMin + params.rutaMin + 10;
  const releaseAt = new Date(scheduledFor.getTime() - anticipoMin * 60_000);
  return { scheduledFor, releaseAt };
}
