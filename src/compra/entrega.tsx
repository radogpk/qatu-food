"use client";

import { useEffect, useState } from "react";
import { type Destino, pedir } from "./carrito";
import { soles } from "../webs/identidad";
import s from "./entrega.module.css";
import { UbicacionDeEntrega } from "./ubicacion";

type Franja = Omit<Destino, "direccion"> & { envioCentimos: number; disponibles: number; inicio: string; fin: string };

export function fechaCorta(fecha: string) {
  return new Intl.DateTimeFormat("es-PE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(fecha + "T12:00:00Z"));
}

function elegir(franja: Franja | undefined, direccion: string, punto?: Destino["punto"]): Destino {
  return { zona: franja?.zona ?? "", fecha: franja?.fecha ?? "", franja: franja?.franja ?? "", direccion, ...(punto ? { punto } : {}) };
}

export type DireccionGuardada = { id: string; etiqueta: string; direccion: string; referencia: string | null };
export function OpcionesDeEntrega({ sede, destino, bloqueado, cambiar, recarga, deliveryPausado = false, motivoDelivery, guardadas = [] }: {
  sede: string; destino: Destino | null; bloqueado: boolean; cambiar: (v: Destino | null) => void; recarga: number;
  deliveryPausado?: boolean; motivoDelivery?: string; guardadas?: DireccionGuardada[];
}) {
  const [opciones, setOpciones] = useState<Franja[]>([]);
  const [intento, setIntento] = useState(0);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let activo = true;
    setFallo(false);
    pedir<{ opciones: Franja[] }>("/api/v1/despacho/opciones?sede=" + encodeURIComponent(sede))
      .then(r => { if (activo) setOpciones(r.opciones); })
      .catch(() => { if (activo) { setOpciones([]); setFallo(true); } });
    return () => { activo = false; };
  }, [sede, intento, recarga]);
  const libres = opciones.filter(o => o.disponibles > 0);
  const zonas = Array.from(new Set(libres.map(o => o.zona)));
  const fechas = libres.filter(o => o.zona === destino?.zona);
  const turnos = fechas.filter(o => o.fecha === destino?.fecha);
  const elegida = turnos.find(o => o.franja === destino?.franja);
  if (!destino && !opciones.length && !fallo && !deliveryPausado) return null;
  return <fieldset className={s.metodo} disabled={bloqueado}><legend>¿Cómo recibirás tu pedido?</legend>
    <div className={s.alternativas}>
      <label><input name="recepcion" type="radio" checked={!destino} onChange={() => cambiar(null)}/> Recojo en el local</label>
      <label><input name="recepcion" type="radio" checked={!!destino} disabled={deliveryPausado || (!destino && !libres.length)}
        onChange={() => cambiar(elegir(libres[0], ""))}/> Delivery a domicilio</label>
    </div>
    {deliveryPausado ? <p role="status">{motivoDelivery || "El delivery está pausado temporalmente. Puedes elegir recojo en el local."}</p>
      : fallo ? <p role="status">No se pudo consultar la cobertura. <button type="button" className="ayp-enlace" onClick={() => setIntento(v => v + 1)}>Volver a consultar</button></p>
      : !libres.length && <p role="status">Los turnos de reparto están completos. Puedes elegir recojo.</p>}
    {destino && <div className={s.campos}>
      <label>Zona de entrega<select value={destino.zona} onChange={e => cambiar(elegir(libres.find(o => o.zona === e.target.value), destino.direccion, destino.punto))}>
        {!zonas.includes(destino.zona) && <option value={destino.zona}>{destino.zona || "Elige una zona"}</option>}
        {zonas.map(z => <option key={z}>{z}</option>)}</select></label>
      <label>Día de entrega<select value={destino.fecha} onChange={e => cambiar(elegir(fechas.find(o => o.fecha === e.target.value), destino.direccion, destino.punto))}>
        {!fechas.some(o => o.fecha === destino.fecha) && <option value={destino.fecha}>{destino.fecha || "Elige un día"}</option>}
        {Array.from(new Set(fechas.map(o => o.fecha))).map(f => <option key={f} value={f}>{fechaCorta(f)}</option>)}</select></label>
      <label>Franja de entrega<select value={destino.franja} onChange={e => cambiar(elegir(turnos.find(o => o.franja === e.target.value), destino.direccion, destino.punto))}>
        {!elegida && <option value={destino.franja}>{destino.franja || "Elige una franja"}</option>}
        {turnos.map(o => <option key={o.franja} value={o.franja}>{o.franja} · {o.inicio}–{o.fin} · {soles(o.envioCentimos)}</option>)}</select></label>
      <label>Dirección de entrega<input value={destino.direccion} maxLength={200} autoComplete="street-address" placeholder="Calle, número y referencia"
        onChange={e => cambiar({ ...destino, direccion: e.target.value })}/></label>
      {guardadas.length > 0 && <div className={s.guardadas} role="group" aria-label="Direcciones guardadas">{guardadas.map(d =>
        <button key={d.id} type="button" className="ayp-enlace" onClick={() => cambiar({ ...destino, direccion: (d.direccion + (d.referencia ? " · " + d.referencia : "")).slice(0, 200) })}>Usar «{d.etiqueta}»</button>)}</div>}
      <UbicacionDeEntrega sede={sede} punto={destino.punto ?? null} franjaCentimos={elegida?.envioCentimos ?? null}
        cambiar={(punto, zona) => {
          const base = punto ? { ...destino, punto } : { zona: destino.zona, franja: destino.franja, fecha: destino.fecha, direccion: destino.direccion };
          if (zona && zona !== destino.zona) { const f = libres.find(o => o.zona === zona); if (f) { cambiar(elegir(f, destino.direccion, punto ?? undefined)); return; } }
          cambiar(base);
        }}/>
      {!elegida && !fallo && opciones.length > 0 && <p role="status">Elige una franja con cupo para cotizar el envío.</p>}
    </div>}
  </fieldset>;
}
