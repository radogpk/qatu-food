"use client";

import type { Punto } from "../lib/geo";
import { MapaReal, type MarcadorMapa } from "../mapa/MapaReal";
import s from "./entrega.module.css";

export type EnVivo = {
  repartidor: Punto; precisionM: number | null; actualizadoEn: string;
  sede: Punto | null; destino: Punto | null; faltanM: number | null;
  etaMin?: number | null; polilinea?: [number, number][] | null;
};

const km = (m: number) => m < 1000 ? `${Math.round(m / 10) * 10} m` : (m / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 }) + " km";

/** 031 · Mapa real del reparto en curso: local, destino, ruta por calles y último punto del repartidor. */
export function RepartoEnVivo({ datos, origen = "Local", destino = "Tu dirección" }: { datos: EnVivo; origen?: string; destino?: string }) {
  const marcadores: MarcadorMapa[] = [
    ...(datos.sede ? [{ id: "sede", punto: datos.sede, tipo: "sede" as const, etiqueta: origen }] : []),
    ...(datos.destino ? [{ id: "destino", punto: datos.destino, tipo: "destino" as const, etiqueta: destino }] : []),
    { id: "repartidor", punto: datos.repartidor, tipo: "repartidor" as const, etiqueta: "Repartidor" },
  ];
  const hace = Math.max(0, Math.round((Date.now() - new Date(datos.actualizadoEn).getTime()) / 1000));
  return <section aria-label="Repartidor en camino" className={s.ubicacion}>
    <MapaReal
      centro={datos.repartidor}
      marcadores={marcadores}
      ruta={datos.polilinea ?? null}
      alto={220}
      etiqueta={`Mapa del reparto: el repartidor está ${datos.faltanM !== null ? "a unos " + km(datos.faltanM) + " de " + destino.toLowerCase() : "en camino"}`}
    />
    <p className={s.estimado} data-testid="repartidor-en-vivo">
      {datos.etaMin ? `Llega en ~${datos.etaMin} min · ` : ""}
      {datos.faltanM !== null ? `A unos ${km(datos.faltanM)} de ${destino.toLowerCase()}` : "Tu pedido está en camino"} · actualizado hace {hace < 60 ? `${hace} s` : `${Math.round(hace / 60)} min`}
    </p>
  </section>;
}
