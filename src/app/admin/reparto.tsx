"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MapaReal } from "../../mapa/MapaReal";
import s from "../gestion/panel.module.css";

type Recargo = { id: string; nombre: string; centimos: number; franja: string | null; activo: boolean };
type Aliado = { id: string; login: string; activo: boolean; franjas: string[];
  tarifa: { activa: boolean; incluidosM: number; porKmCentimos: number; maxM: number; extraBps: number } | null;
  zonas: { zona: string; poligono: [number, number][] | null }[]; recargos: Recargo[] };
type SedeReparto = { id: string; nombre: string; comercio: string; lat: number | null; lng: number | null; aliado: string | null };
type Reparto = { aliados: Aliado[]; sedes: SedeReparto[] };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);
const numero = (f: FormData, k: string) => Number(String(f.get(k) ?? "").replace(",", "."));
const textoPoligono = (p: [number, number][] | null) => (p ?? []).map(([a, b]) => `${a}, ${b}`).join("\n");
function leerVertices(texto: string): [number, number][] {
  return texto.split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
    const [a, b] = l.split(/[,;\s]+/).filter(Boolean).map(Number);
    return [a, b];
  });
}

function EditorZona({ aliadoId, zona, inicial, ocupado, guardar }: {
  aliadoId: string;
  zona: string;
  inicial: [number, number][] | null;
  ocupado: boolean;
  guardar: (vertices: [number, number][]) => void;
}) {
  const [texto, setTexto] = useState(() => textoPoligono(inicial));
  useEffect(() => { setTexto(textoPoligono(inicial)); }, [inicial]);
  const vertices = leerVertices(texto).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));

  return (
    <form className={s.ajustes} aria-label={`Polígono de ${zona}`} onSubmit={(e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      guardar(leerVertices(texto));
    }}>
      <MapaReal
        centro={vertices[0] ? { lat: vertices[0][0], lng: vertices[0][1] } : undefined}
        poligonos={vertices.length >= 3 ? [{ nombre: zona, vertices }] : []}
        marcadores={vertices.slice(0, 12).map(([lat, lng], i) => ({
          id: `${aliadoId}-${zona}-${i}`,
          punto: { lat, lng },
          tipo: i === 0 ? "sede" : "destino",
          etiqueta: `Vértice ${i + 1}`,
        }))}
        alClic={p => setTexto(prev => (prev.trim() ? prev.trim() + "\n" : "") + `${p.lat}, ${p.lng}`)}
        alto={200}
        etiqueta={`Mapa para dibujar la zona ${zona} de ${aliadoId}. Haz clic para añadir vértices.`}
      />
      <div className={s.botones}>
        <button type="button" className={s.secundario} disabled={ocupado || !vertices.length}
          onClick={() => setTexto(textoPoligono(vertices.slice(0, -1)))}>Deshacer vértice</button>
        <button type="button" className={s.secundario} disabled={ocupado || !vertices.length}
          onClick={() => setTexto("")}>Limpiar polígono</button>
      </div>
      <label>{zona}: vértices (clic en el mapa o una línea por vértice: latitud, longitud)
        <textarea name="vertices" rows={5} required value={texto} onChange={e => setTexto(e.target.value)} className={s.textarea}/></label>
      <button className={s.secundario} disabled={ocupado}>Guardar zona {zona}</button>
    </form>
  );
}

/** 031 · Ubicación de sedes, zonas dibujadas en mapa real, tarifa por distancia de ruta y recargos. */
export function RepartoAdmin({ api, alError, alAviso }: { api: Api; alError: (e: unknown) => void; alAviso: (m: string) => void }) {
  const [datos, setDatos] = useState<Reparto | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cargar = useCallback(async () => { try { setDatos(await api<Reparto>("reparto")); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void cargar(); }, [cargar]);
  async function operar(tarea: () => Promise<unknown>, mensaje: string) {
    setOcupado(true);
    try { await tarea(); alAviso(mensaje); await cargar(); } catch (e) { alError(e); } finally { setOcupado(false); }
  }
  if (!datos) return <p role="status">Cargando el reparto…</p>;
  const ruta = (id: string) => "reparto/aliados/" + encodeURIComponent(id);
  return <section aria-labelledby="titulo-reparto">
    <div className={s.titulo}><h2 id="titulo-reparto">Reparto por distancia</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
    <p className={s.aux}>El recorrido se calcula por calles reales sobre el mapa de Huamanga. Puedes dibujar zonas haciendo clic en el mapa o escribiendo coordenadas.</p>
    {datos.aliados.map(a => <article key={a.id} className={s.pedido} aria-label={`Aliado ${a.id}`}>
      <h3>{a.id} · {a.login}{a.activo ? "" : " (inactivo)"}</h3>
      <form className={s.ajustes} aria-label={`Tarifa por distancia de ${a.id}`} onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault(); const f = new FormData(e.currentTarget);
        void operar(() => api(ruta(a.id) + "/tarifa", "PUT", { activa: f.get("activa") === "on",
          incluidosM: Math.round(numero(f, "incluidos") * 1000), porKmCentimos: Math.round(numero(f, "porKm") * 100),
          maxM: Math.round(numero(f, "maximo") * 1000), extraBps: Math.round(numero(f, "parte") * 100) }), "Tarifa guardada.");
      }}>
        <label className={s.check}><input type="checkbox" name="activa" defaultChecked={a.tarifa?.activa ?? false}/> Cobrar el envío por distancia</label>
        <label>Km incluidos<input name="incluidos" inputMode="decimal" required defaultValue={(a.tarifa?.incluidosM ?? 2000) / 1000}/></label>
        <label>Precio por km adicional (S/)<input name="porKm" inputMode="decimal" required defaultValue={((a.tarifa?.porKmCentimos ?? 100) / 100).toFixed(2)}/></label>
        <label>Distancia máxima (km)<input name="maximo" inputMode="decimal" required defaultValue={(a.tarifa?.maxM ?? 8000) / 1000}/></label>
        <label>Parte del aliado en lo adicional (%)<input name="parte" inputMode="decimal" required defaultValue={(a.tarifa?.extraBps ?? 10000) / 100}/></label>
        <button className={s.primario} disabled={ocupado}>Guardar tarifa</button>
      </form>

      <h4>Zonas</h4>
      {a.zonas.map(z => (
        <EditorZona
          key={z.zona}
          aliadoId={a.id}
          zona={z.zona}
          inicial={z.poligono}
          ocupado={ocupado}
          guardar={poligono => void operar(() => api(ruta(a.id) + "/zonas/" + encodeURIComponent(z.zona), "PUT", { poligono }), `Zona ${z.zona} guardada.`)}
        />
      ))}

      <h4>Recargos</h4>
      {a.recargos.length === 0 ? <p className={s.vacio}>Sin recargos.</p>
        : <ul className={s.lineas} aria-label={`Recargos de ${a.id}`}>{a.recargos.map(r => <li key={r.id}>
          <span><b>{r.nombre}</b> · {soles(r.centimos)} · {r.franja ?? "todas las franjas"} · {r.activo ? "activo" : "inactivo"}</span>
          <button className={s.secundario} disabled={ocupado} onClick={() => void operar(() => api("reparto/recargos/" + r.id, "PATCH", { activo: !r.activo }),
            `Recargo ${r.nombre} ${r.activo ? "desactivado" : "activado"}.`)}>{r.activo ? "Desactivar" : "Activar"} {r.nombre}</button>
        </li>)}</ul>}
      <form className={s.ajustes} aria-label={`Nuevo recargo de ${a.id}`} onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        void operar(async () => { await api(ruta(a.id) + "/recargos", "POST", { nombre: String(f.get("nombre") ?? ""),
          centimos: Math.round(numero(f, "monto") * 100), franja: String(f.get("franja") ?? "") || null }); form.reset(); }, "Recargo creado (inactivo).");
      }}>
        <label>Nombre del recargo<input name="nombre" required minLength={2} maxLength={40} placeholder="Lluvia"/></label>
        <label>Monto (S/)<input name="monto" inputMode="decimal" required/></label>
        <label>Franja<select name="franja" defaultValue=""><option value="">Todas las franjas</option>{a.franjas.map(f => <option key={f}>{f}</option>)}</select></label>
        <button className={s.secundario} disabled={ocupado}>Crear recargo</button>
      </form>
    </article>)}

    <h3>Ubicación de las sedes</h3>
    <ul className={s.lineas} aria-label="Ubicación de las sedes">{datos.sedes.map(sd => <li key={sd.id}>
      <form className={s.ajustes} aria-label={`Ubicación de ${sd.id}`} onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault(); const f = new FormData(e.currentTarget);
        void operar(() => api("reparto/sedes/" + encodeURIComponent(sd.id), "PUT", { lat: numero(f, "lat"), lng: numero(f, "lng") }), `Ubicación de ${sd.nombre} guardada.`);
      }}>
        <span><b>{sd.comercio}</b> · {sd.nombre} ({sd.id}){sd.aliado ? " · " + sd.aliado : ""}</span>
        <label>Latitud<input name="lat" inputMode="decimal" required defaultValue={sd.lat ?? ""}/></label>
        <label>Longitud<input name="lng" inputMode="decimal" required defaultValue={sd.lng ?? ""}/></label>
        <button className={s.secundario} disabled={ocupado}>Guardar ubicación</button>
      </form>
    </li>)}</ul>
  </section>;
}
