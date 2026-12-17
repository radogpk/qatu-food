"use client";

import { useEffect, useId, useState } from "react";
import type { Punto } from "../lib/geo";
import "./mapa.css";

export interface LugarSugerido {
  nombre: string;
  tipo: string;
  lat: number;
  lng: number;
}

/** Buscador local de calles, plazas, mercados y puntos de referencia de Huamanga (sin internet). */
export function BuscadorDireccion({
  etiqueta = "Buscar calle o referencia",
  placeholder = "Ej. Plaza de Armas, Mercado Santa Clara…",
  alElegir,
}: {
  etiqueta?: string;
  placeholder?: string;
  alElegir: (lugar: LugarSugerido & { punto: Punto }) => void;
}) {
  const id = useId();
  const listaId = useId();
  const [consulta, setConsulta] = useState("");
  const [lugares, setLugares] = useState<LugarSugerido[]>([]);
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    const q = consulta.trim();
    if (q.length < 2) { setLugares([]); return; }
    const control = new AbortController();
    const reloj = setTimeout(() => {
      fetch(`/api/v1/mapa/buscar?q=${encodeURIComponent(q)}&limite=8`, { signal: control.signal })
        .then(r => r.ok ? r.json() : { lugares: [] })
        .then((d: { lugares: LugarSugerido[] }) => { setLugares(d.lugares ?? []); setAbierto(true); })
        .catch(() => { /* abortado */ });
    }, 180);
    return () => { clearTimeout(reloj); control.abort(); };
  }, [consulta]);

  return (
    <div className="qf-buscador-dir">
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-controls={listaId}
        aria-expanded={abierto && lugares.length > 0}
        value={consulta}
        placeholder={placeholder}
        autoComplete="off"
        onChange={e => setConsulta(e.target.value)}
        onFocus={() => { if (lugares.length) setAbierto(true); }}
      />
      {abierto && lugares.length > 0 && (
        <ul id={listaId} className="qf-buscador-lista" role="listbox" aria-label="Lugares encontrados en Huamanga">
          {lugares.map((l, i) => (
            <li key={`${l.nombre}-${l.tipo}-${i}`} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  setConsulta(l.nombre);
                  setAbierto(false);
                  alElegir({ ...l, punto: { lat: l.lat, lng: l.lng } });
                }}
              >
                <span>{l.nombre}</span>
                <span className="qf-buscador-tipo">{l.tipo}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
