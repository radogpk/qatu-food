"use client";

import { useEffect, useMemo, useState } from "react";
import { dentro, recorridoM, type Punto, type Vertice } from "../lib/geo";
import { BuscadorDireccion } from "../mapa/BuscadorDireccion";
import { MapaReal, type MarcadorMapa } from "../mapa/MapaReal";
import { soles } from "../webs/identidad";
import s from "./entrega.module.css";

export type Mapa = {
  sede: Punto | null; zonas: { zona: string; poligono: Vertice[] }[];
  porDistancia: { incluidosM: number; porKmCentimos: number; maxM: number; recargos: { nombre: string; centimos: number; franja: string | null }[] } | null;
};

const km = (m: number) => (m / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 }) + " km";

/**
 * Ubicación de entrega: mapa real de Huamanga (MapLibre + teselas OSM locales), buscador local sin internet,
 * «Usar mi ubicación» y alternativa accesible por coordenadas escritas.
 */
export function UbicacionDeEntrega({ sede, punto, franjaCentimos, cambiar }: {
  sede: string; punto: Punto | null; franjaCentimos: number | null; cambiar: (p: Punto | null, zona: string | null, referencia?: string) => void;
}) {
  const [mapa, setMapa] = useState<Mapa | null>(null);
  const [texto, setTexto] = useState({ lat: punto ? String(punto.lat) : "", lng: punto ? String(punto.lng) : "" });
  const [aviso, setAviso] = useState("");
  const [ruta, setRuta] = useState<{ distanciaM: number; duracionMin: number; polilinea: [number, number][] } | null>(null);

  useEffect(() => {
    let activo = true;
    fetch("/api/v1/despacho/mapa?sede=" + encodeURIComponent(sede), { cache: "no-store" }).then(r => r.ok ? r.json() : null)
      .then(m => { if (activo) setMapa(m); }).catch(() => { if (activo) setMapa(null); });
    return () => { activo = false; };
  }, [sede]);

  useEffect(() => { if (punto) setTexto({ lat: String(punto.lat), lng: String(punto.lng) }); }, [punto]);

  useEffect(() => {
    if (!punto || !mapa?.sede) { setRuta(null); return; }
    let activo = true;
    fetch("/api/v1/mapa/ruta", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origen: mapa.sede, destino: punto }),
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (activo && d) setRuta(d); })
      .catch(() => { if (activo) setRuta(null); });
    return () => { activo = false; };
  }, [punto, mapa?.sede]);

  const marcadores = useMemo<MarcadorMapa[]>(() => {
    const lista: MarcadorMapa[] = [];
    if (mapa?.sede) lista.push({ id: "sede", punto: mapa.sede, tipo: "sede", etiqueta: "Local" });
    if (punto) lista.push({ id: "destino", punto, tipo: "destino", etiqueta: "Tu entrega", arrastrable: true, alMover: p => elegir(p) });
    return lista;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapa?.sede, punto]);

  if (!mapa || (!mapa.zonas.length && !mapa.porDistancia)) return null;
  const m = mapa;

  function elegir(p: Punto, referencia?: string) {
    setAviso("");
    const zona = m.zonas.find(z => dentro(z.poligono, p))?.zona ?? null;
    if (m.zonas.length && !zona) setAviso("Ese punto está fuera de las zonas de reparto. Puedes elegir recojo.");
    cambiar(p, zona, referencia);
  }
  function escribir(campo: "lat" | "lng", valor: string) {
    const nuevo = { ...texto, [campo]: valor };
    setTexto(nuevo);
    const lat = Number(nuevo.lat.replace(",", ".")), lng = Number(nuevo.lng.replace(",", "."));
    if (nuevo.lat && nuevo.lng && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) elegir({ lat, lng });
  }
  function miUbicacion() {
    if (!("geolocation" in navigator)) { setAviso("Este navegador no comparte la ubicación. Marca el punto en el mapa."); return; }
    setAviso("Buscando tu ubicación…");
    navigator.geolocation.getCurrentPosition(
      p => elegir({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }),
      () => setAviso("No se pudo obtener tu ubicación. Marca el punto en el mapa o escribe las coordenadas."),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 });
  }

  const distancia = ruta?.distanciaM ?? (punto && m.sede ? recorridoM(m.sede, punto) : null);
  const tarifa = m.porDistancia;
  const adicionales = tarifa && distancia !== null ? Math.ceil(Math.max(0, distancia - tarifa.incluidosM) / 1000) : 0;

  return <fieldset className={s.ubicacion} aria-label="Ubicación de entrega">
    <legend>Ubicación de entrega{tarifa ? "" : " (opcional)"}</legend>
    <BuscadorDireccion alElegir={l => elegir(l.punto, l.nombre)} />
    <MapaReal
      centro={punto ?? m.sede}
      marcadores={marcadores}
      poligonos={m.zonas.map(z => ({ nombre: z.zona, vertices: z.poligono }))}
      ruta={ruta?.polilinea ?? null}
      alClic={p => elegir(p)}
      alto={230}
      etiqueta="Mapa de Huamanga para marcar la entrega"
    />
    <div className={s.coordenadas}>
      <button type="button" className="ayp-boton secundaria" onClick={miUbicacion}>Usar mi ubicación</button>
      <label>Latitud<input inputMode="decimal" value={texto.lat} onChange={e => escribir("lat", e.target.value)} placeholder="-13.1631"/></label>
      <label>Longitud<input inputMode="decimal" value={texto.lng} onChange={e => escribir("lng", e.target.value)} placeholder="-74.2236"/></label>
    </div>
    {aviso && <p role="status">{aviso}</p>}
    {distancia !== null && <p className={s.estimado} data-testid="estimado-distancia">
      Ruta por calles {km(distancia)}{ruta ? ` (~${ruta.duracionMin} min)` : ""}
      {tarifa && (distancia > tarifa.maxM ? ` · fuera del alcance (máximo ${km(tarifa.maxM)})`
        : ` · ${adicionales ? `${adicionales} km adicionales × ${soles(tarifa.porKmCentimos)}` : `incluidos ${km(tarifa.incluidosM)}`}`
          + (franjaCentimos !== null ? ` · envío estimado ${soles(franjaCentimos + adicionales * tarifa.porKmCentimos)} más recargos vigentes` : ""))}
    </p>}
    {tarifa && !punto && <p className={s.estimado}>El envío se calcula por distancia de ruta: incluye {km(tarifa.incluidosM)} y luego {soles(tarifa.porKmCentimos)} por km.</p>}
  </fieldset>;
}
