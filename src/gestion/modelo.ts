import type { EstadoAtencion } from "../lib/horarios";
import type { MedioPago } from "../lib/pagos";

export type AtencionSede = EstadoAtencion;

export type Rol = "dueno" | "encargado" | "cocina";
export type Estado = "recibido" | "confirmado" | "en preparación" | "listo" | "recogido" | "rechazado" | "cancelado" | "entregado";

export type Personal = {
  login: string;
  rol: Rol;
  sede: string;
  nombreSede: string;
  comercio: string;
  slug: string;
  nombreComercio: string;
  /** Verdadero tras un restablecimiento de acceso: solo puede cambiar la clave. */
  debeCambiarClave?: boolean;
};

export type PedidoTurno = {
  referencia: string;
  estado: Estado;
  fecha: string;
  sede: string;
  productos: Array<{ nombre: string; cantidad: number }>;
  modo?: "recojo" | "delivery";
  estadoReparto?: string | null;
  sinRepartidorDesde?: string | null;   // 029 · nadie aceptó o no hay nadie disponible
  repartidor?: string | null;
  soltadoEn?: string | null;            // 030 · un repartidor lo soltó antes de recogerlo; se busca otro
  origen?: string;
  totalCentimos?: number;
  comprador?: string;
  contacto?: string;
  pago?: "pendiente" | "pagado en local" | "contraentrega" | "sin cobro";
  medioPago?: MedioPago;
  pagaConCentimos?: number | null;
  vueltoCentimos?: number | null;
  estadoPago?: "por_pagar" | "por_confirmar" | "confirmado" | "rechazado" | null;
  comprobante?: { id: string; codigo: string | null; captura: boolean; fecha: string } | null;
  comisionCentimos?: number;
  historial?: Array<{ estado: Estado; actor: string; motivo: string | null; fecha: string }>;
};

import type { GrupoOpciones } from "../lib/variantes";

export type ProductoGestion = {
  id: string;
  nombre: string;
  precioCentimos: number;
  disponible: boolean;
  imagen: string | null;
  archivado: boolean;
  version: number;
  gruposOpciones: GrupoOpciones[];
};
export type Resumen = {
  pagadoLocalCentimos: number;
  comisionCentimos: number;
  pedidosCobrados: number;
  porMedio: Record<MedioPago, { cantidad: number; pagadoCentimos: number }>;
  pagosDigitales: Record<"por_pagar" | "por_confirmar" | "confirmado" | "rechazado", { cantidad: number; centimos: number }>;
};
export type Configuracion = { diseno: string; plan: string; tasaPuntos: number; disenos: string[]; mediosPago: MedioPago[];
  celularBilletera: string | null; titularBilletera: string | null };

const transiciones: Record<Estado, Estado[]> = {
  recibido: ["confirmado", "rechazado"],
  confirmado: ["en preparación", "cancelado"],
  "en preparación": ["listo", "cancelado"],
  listo: ["recogido", "cancelado"],
  recogido: [], rechazado: [], cancelado: [], entregado: [],
};

export function reconoceEstado(valor: unknown): valor is Estado {
  return typeof valor === "string" && Object.hasOwn(transiciones, valor);
}

export function acciones(estado: Estado, rol: Rol): Estado[] {
  return transiciones[estado].filter((destino) => permiteDestino(rol, destino));
}

export function permiteDestino(rol: Rol, destino: Estado) {
  return destino !== "recibido" && destino !== "entregado" && (rol !== "cocina" || destino === "en preparación" || destino === "listo");
}

export function soles(centimos: number) {
  return "S/ " + (centimos / 100).toFixed(2);
}
