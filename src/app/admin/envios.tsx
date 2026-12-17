"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";

type Tarifa = { carrierId: string | null; activa: boolean; provisional: boolean; baseCentimos: number; incluidosM: number; porKmCentimos: number;
  minimoCentimos: number; maxM: number; medianoCentimos: number; grandeCentimos: number; aliadoBps: number; actualizadoPor: string; actualizadoEn: string };
type Datos = { tarifa: Tarifa; aliados: { id: string; activo: boolean }[];
  recientes: { referencia: string; estado: string; aliado: string; descripcion: string; distanciaM: number; totalCentimos: number; aliadoCentimos: number;
    medioPago: string; provisional: boolean; liquidadoEn: string | null }[];
  porLiquidar: { aliado: string; envios: number; cobradoCentimos: number; aliadoCentimos: number; plataformaCentimos: number }[]; ingresosCentimos: number };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);
const aCentimos = (f: FormData, k: string) => Math.round(Number(String(f.get(k) ?? "").replace(",", ".")) * 100);
const aEntero = (f: FormData, k: string) => Math.round(Number(String(f.get(k) ?? "").replace(",", ".")));

/** 027 · Envíos punto a punto: tarifas PROVISIONALES, envíos recientes y liquidación con el aliado. */
export function EnviosAdmin({ api, alError, alAviso }: { api: Api; alError: (e: unknown) => void; alAviso: (m: string) => void }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cargar = useCallback(async () => { try { setDatos(await api<Datos>("envios")); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void cargar(); }, [cargar]);
  async function operar(tarea: () => Promise<unknown>, mensaje: string) {
    setOcupado(true);
    try { await tarea(); alAviso(mensaje); await cargar(); } catch (e) { alError(e); } finally { setOcupado(false); }
  }
  if (!datos) return <p role="status">Cargando Envíos…</p>;
  const t = datos.tarifa;
  return <section aria-labelledby="titulo-envios">
    <div className={s.titulo}><h2 id="titulo-envios">Envíos punto a punto</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
    {t.provisional && <p role="note" className={s.alerta}><strong>Tarifas PROVISIONALES.</strong> Son valores de ensayo hasta que el fundador defina las definitivas;
      el comprador ve «tarifa provisional» en la cotización y el seguimiento.</p>}
    <p><b>Ingresos por Envíos en la caja: {soles(datos.ingresosCentimos)}</b> · Estado: {t.activa ? "activo" : "pausado"} · última edición {t.actualizadoPor}</p>
    <form className={s.ajustes} aria-label="Tarifa de Envíos" onSubmit={(e: FormEvent<HTMLFormElement>) => {
      e.preventDefault(); const f = new FormData(e.currentTarget);
      void operar(() => api("envios/tarifa", "PUT", { aliado: String(f.get("aliado") ?? "") || null, activa: f.get("activa") === "on", provisional: f.get("provisional") === "on",
        baseCentimos: aCentimos(f, "base"), incluidosM: aEntero(f, "incluidos"), porKmCentimos: aCentimos(f, "porKm"), minimoCentimos: aCentimos(f, "minimo"),
        maxM: aEntero(f, "max"), medianoCentimos: aCentimos(f, "mediano"), grandeCentimos: aCentimos(f, "grande"), aliadoBps: Math.round(Number(f.get("aliado%")) * 100) }),
      "Tarifa de Envíos guardada.");
    }}>
      <label className={s.check}><input type="checkbox" name="activa" defaultChecked={t.activa}/> Envíos activo</label>
      <label className={s.check}><input type="checkbox" name="provisional" defaultChecked={t.provisional}/> Tarifas provisionales</label>
      <label>Aliado<select name="aliado" defaultValue={t.carrierId ?? ""}><option value="">Primer aliado activo</option>
        {datos.aliados.map(a => <option key={a.id} value={a.id}>{a.id}{a.activo ? "" : " (inactivo)"}</option>)}</select></label>
      <label>Tarifa base (S/)<input name="base" inputMode="decimal" required defaultValue={(t.baseCentimos / 100).toFixed(2)}/></label>
      <label>Metros incluidos<input name="incluidos" inputMode="numeric" required defaultValue={t.incluidosM}/></label>
      <label>Por km adicional (S/)<input name="porKm" inputMode="decimal" required defaultValue={(t.porKmCentimos / 100).toFixed(2)}/></label>
      <label>Mínimo (S/)<input name="minimo" inputMode="decimal" required defaultValue={(t.minimoCentimos / 100).toFixed(2)}/></label>
      <label>Alcance máximo (m)<input name="max" inputMode="numeric" required defaultValue={t.maxM}/></label>
      <label>Recargo mediano (S/)<input name="mediano" inputMode="decimal" required defaultValue={(t.medianoCentimos / 100).toFixed(2)}/></label>
      <label>Recargo grande (S/)<input name="grande" inputMode="decimal" required defaultValue={(t.grandeCentimos / 100).toFixed(2)}/></label>
      <label>Parte del aliado (%)<input name="aliado%" inputMode="decimal" required defaultValue={t.aliadoBps / 100}/></label>
      <button className={s.secundario} disabled={ocupado}>Guardar tarifa</button>
    </form>
    <h3>Por liquidar con el aliado</h3>
    {datos.porLiquidar.length === 0 ? <p className={s.vacio}>No hay envíos entregados por liquidar.</p>
      : <ul className={s.lineas} aria-label="Envíos por liquidar">{datos.porLiquidar.map(p => <li key={p.aliado}>
        <span><b>{p.aliado}</b> · {p.envios} envío(s) · cobrado {soles(p.cobradoCentimos)} · aliado {soles(p.aliadoCentimos)} · plataforma {soles(p.plataformaCentimos)}</span>
        <button className={s.secundario} disabled={ocupado} onClick={() => void operar(() => api("envios/liquidar/" + encodeURIComponent(p.aliado), "POST"),
          `Liquidación de Envíos con ${p.aliado} registrada.`)}>Liquidar {p.aliado}</button></li>)}</ul>}
    <h3>Recientes</h3>
    {datos.recientes.length === 0 ? <p className={s.vacio}>Aún no hay envíos.</p>
      : <ul className={s.lineas} aria-label="Envíos recientes">{datos.recientes.map(r => <li key={r.referencia}>
        <span><b>{r.referencia}</b> · {r.estado} · {r.descripcion} · {(r.distanciaM / 1000).toFixed(1)} km · {soles(r.totalCentimos)} ({r.medioPago})
          {r.provisional ? " · provisional" : ""}{r.liquidadoEn ? " · liquidado" : ""}</span></li>)}</ul>}
  </section>;
}
