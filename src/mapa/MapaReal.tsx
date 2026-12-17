"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Punto, Vertice } from "../lib/geo";
import "./mapa.css";

export interface MarcadorMapa {
  id: string;
  punto: Punto;
  tipo: "sede" | "destino" | "repartidor" | "origen";
  etiqueta?: string;
  arrastrable?: boolean;
  alMover?: (p: Punto) => void;
}

export interface PoligonoMapa {
  nombre: string;
  vertices: Vertice[];
  color?: string;
}

const CENTRO_HUAMANGA: [number, number] = [-74.2257, -13.1604];
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Mapa real de Huamanga con MapLibre GL JS usando exclusivamente las teselas locales de OpenStreetMap.
 * Incluye siempre la atribución obligatoria «© colaboradores de OpenStreetMap».
 */
export function MapaReal({
  centro,
  zoom = 14.5,
  marcadores = [],
  poligonos = [],
  ruta = null,
  alClic,
  alto = 240,
  etiqueta = "Mapa de Huamanga",
}: {
  centro?: Punto | null;
  zoom?: number;
  marcadores?: MarcadorMapa[];
  poligonos?: PoligonoMapa[];
  ruta?: [number, number][] | null;
  alClic?: (p: Punto) => void;
  alto?: number;
  etiqueta?: string;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<maplibregl.Map | null>(null);
  const listoRef = useRef(false);
  const marcadoresRef = useRef<maplibregl.Marker[]>([]);
  const alClicRef = useRef(alClic);
  alClicRef.current = alClic;

  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    let mapa: maplibregl.Map | null = null;
    try {
      maplibregl.setWorkerUrl("/mapa/maplibre-gl-worker.mjs");
      const origin = window.location.origin;
      mapa = new maplibregl.Map({
        container: el,
        attributionControl: false,
        center: centro ? [centro.lng, centro.lat] : CENTRO_HUAMANGA,
        zoom,
        minZoom: 13,
        maxZoom: 17,
        maxBounds: [[-74.265, -13.205], [-74.165, -13.115]],
        style: {
          version: 8,
          sources: {
            osm: {
              type: "raster",
              tiles: [`${origin}/api/v1/mapa/teselas/{z}/{x}/{y}.png`],
              tileSize: 256,
              minzoom: 13,
              maxzoom: 17,
              bounds: [-74.26, -13.20, -74.17, -13.12],
            },
          },
          layers: [{ id: "osm-huamanga", type: "raster", source: "osm" }],
        },
      });
      mapaRef.current = mapa;
      mapa.on("load", () => {
        listoRef.current = true;
        if (!mapa) return;
        mapa.addSource("zonas", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        mapa.addLayer({
          id: "zonas-relleno",
          type: "fill",
          source: "zonas",
          paint: { "fill-color": "#d6084c", "fill-opacity": 0.1 },
        });
        mapa.addLayer({
          id: "zonas-borde",
          type: "line",
          source: "zonas",
          paint: { "line-color": "#d6084c", "line-width": 2, "line-dasharray": [2, 2] },
        });
        mapa.addSource("ruta", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        mapa.addLayer({
          id: "ruta-linea",
          type: "line",
          source: "ruta",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": "#d6084c", "line-width": 4.5, "line-opacity": 0.9 },
        });
      });
      mapa.on("click", (e: maplibregl.MapMouseEvent) => {
        if (alClicRef.current) {
          alClicRef.current({ lat: r6(e.lngLat.lat), lng: r6(e.lngLat.lng) });
        }
      });
    } catch {
      mapaRef.current = null;
    }
    return () => {
      listoRef.current = false;
      for (const m of marcadoresRef.current) m.remove();
      marcadoresRef.current = [];
      mapa?.remove();
      mapaRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Actualizar polígonos y ruta cuando el mapa ya cargó
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa) return;
    const aplicar = () => {
      const zSrc = mapa.getSource("zonas") as maplibregl.GeoJSONSource | undefined;
      if (zSrc) {
        zSrc.setData({
          type: "FeatureCollection",
          features: poligonos
            .filter(p => p.vertices.length >= 3)
            .map(p => ({
              type: "Feature",
              properties: { nombre: p.nombre },
              geometry: {
                type: "Polygon",
                coordinates: [[...p.vertices.map(([la, ln]) => [ln, la]), [p.vertices[0][1], p.vertices[0][0]]]],
              },
            })),
        });
      }
      const rSrc = mapa.getSource("ruta") as maplibregl.GeoJSONSource | undefined;
      if (rSrc) {
        rSrc.setData(ruta && ruta.length >= 2
          ? {
              type: "FeatureCollection",
              features: [{
                type: "Feature",
                properties: {},
                geometry: { type: "LineString", coordinates: ruta.map(([la, ln]) => [ln, la]) },
              }],
            }
          : { type: "FeatureCollection", features: [] });
      }
    };
    if (listoRef.current) aplicar();
    else mapa.once("load", aplicar);
  }, [poligonos, ruta]);

  // Actualizar marcadores y encuadre
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa) return;
    for (const m of marcadoresRef.current) m.remove();
    marcadoresRef.current = [];

    for (const item of marcadores) {
      const el = document.createElement("div");
      el.className = `qf-pin qf-pin-${item.tipo}`;
      el.title = item.etiqueta ?? item.tipo;
      el.textContent = item.tipo === "sede" || item.tipo === "origen" ? "L" : item.tipo === "repartidor" ? "R" : "E";
      const marker = new maplibregl.Marker({ element: el, draggable: !!item.arrastrable })
        .setLngLat([item.punto.lng, item.punto.lat])
        .addTo(mapa);
      if (item.arrastrable && item.alMover) {
        const cb = item.alMover;
        marker.on("dragend", () => {
          const ll = marker.getLngLat();
          cb({ lat: r6(ll.lat), lng: r6(ll.lng) });
        });
      }
      marcadoresRef.current.push(marker);
    }

    if (marcadores.length >= 2) {
      const bounds = new maplibregl.LngLatBounds();
      for (const m of marcadores) bounds.extend([m.punto.lng, m.punto.lat]);
      if (ruta) for (const [la, ln] of ruta) bounds.extend([ln, la]);
      mapa.fitBounds(bounds, { padding: 38, maxZoom: 16, duration: 250 });
    } else if (marcadores.length === 1 && centro) {
      mapa.panTo([centro.lng, centro.lat], { duration: 200 });
    }
  }, [marcadores, ruta, centro]);

  return (
    <div className="qf-mapa-caja" data-testid="mapa-real">
      <div
        ref={contenedor}
        className="qf-mapa-lienzo"
        style={{ height: alto }}
        role="region"
        aria-label={etiqueta}
      />
      <p className="qf-mapa-atrib">© colaboradores de OpenStreetMap</p>
    </div>
  );
}
