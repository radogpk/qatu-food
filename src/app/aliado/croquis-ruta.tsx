"use client";

import { useEffect, useMemo, useState } from "react";
import { recorridoM } from "../../lib/geo";
import { MapaReal, type MarcadorMapa } from "../../mapa/MapaReal";

type Punto = { lat: number; lng: number };
const km = (m: number) => (m / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 }) + " km";

/** 031 · Mapa real de la ruta del repartidor: recojo, entrega, ruta por calles, tiempo estimado y enlace `geo:` al teléfono. */
export function CroquisRuta({ recojo, entrega, yo, etiquetaRecojo = "Recojo", etiquetaEntrega = "Entrega", enCamino = false }:
  { recojo: Punto | null; entrega: Punto | null; yo?: Punto | null; etiquetaRecojo?: string; etiquetaEntrega?: string; enCamino?: boolean }) {
  const [ruta, setRuta] = useState<{ distanciaM: number; duracionMin: number; polilinea: [number, number][] } | null>(null);

  const origenRuta = enCamino && yo ? yo : recojo;
  const destinoRuta = !enCamino && yo && recojo ? recojo : entrega;

  useEffect(() => {
    if (!origenRuta || !destinoRuta) { setRuta(null); return; }
    let activo = true;
    fetch("/api/v1/mapa/ruta", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origen: origenRuta, destino: destinoRuta }),
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (activo && d) setRuta(d); })
      .catch(() => { if (activo) setRuta(null); });
    return () => { activo = false; };
  }, [origenRuta?.lat, origenRuta?.lng, destinoRuta?.lat, destinoRuta?.lng]);

  const marcadores = useMemo<MarcadorMapa[]>(() => {
    const lista: MarcadorMapa[] = [];
    if (recojo) lista.push({ id: "recojo", punto: recojo, tipo: "origen", etiqueta: etiquetaRecojo });
    if (entrega) lista.push({ id: "entrega", punto: entrega, tipo: "destino", etiqueta: etiquetaEntrega });
    if (yo) lista.push({ id: "yo", punto: yo, tipo: "repartidor", etiqueta: "Tu posición" });
    return lista;
  }, [recojo, entrega, yo, etiquetaRecojo, etiquetaEntrega]);

  if (!recojo || !entrega) return null;
  const distancia = ruta?.distanciaM ?? recorridoM(recojo, entrega);
  const objetivo = enCamino ? entrega : recojo;
  const geoHref = `geo:${objetivo.lat},${objetivo.lng}?q=${objetivo.lat},${objetivo.lng}`;

  return <div className="qf-ruta-caja">
    <MapaReal
      centro={yo ?? recojo}
      marcadores={marcadores}
      ruta={ruta?.polilinea ?? null}
      alto={190}
      etiqueta={`Ruta de unos ${km(distancia)} entre ${etiquetaRecojo.toLowerCase()} y ${etiquetaEntrega.toLowerCase()}`}
    />
    <p className="qf-ruta-resumen" data-testid="ruta-repartidor">
      {km(distancia)} por calles{ruta ? ` · ~${ruta.duracionMin} min` : ""} ·{" "}
      <a href={geoHref} className="qf-ruta-geo">Abrir en navegación del teléfono</a>
    </p>
  </div>;
}
