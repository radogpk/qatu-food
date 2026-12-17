"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";
import { soles } from "../gestion/reportes";

type Fila = { comercio: string; nombre: string; pedidos: number; productosCentimos: number; comisionCentimos: number };
type ReportePlataforma = { desde: string; hasta: string; totales: { pedidos: number; productosCentimos: number; comisionCentimos: number }; comercios: Fila[];
  envioGratis?: { pedidos: number; costoCentimos: number }; envios?: { envios: number; cobradoCentimos: number; plataformaCentimos: number } };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());

/** 019 · Ventas por comercio y total de la plataforma para un rango. */
export function ReportesAdmin({ api, alError }: { api: Api; alError: (e: unknown) => void }) {
  const [rango, setRango] = useState({ desde: hoy(), hasta: hoy() });
  const [datos, setDatos] = useState<ReportePlataforma | null>(null);
  const leer = useCallback(async (q: string) => { try { setDatos(await api<ReportePlataforma>("reportes?" + q)); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void leer(new URLSearchParams({ desde: hoy(), hasta: hoy() }).toString()); }, [leer]);
  function enviar(e: FormEvent) { e.preventDefault(); void leer(new URLSearchParams(rango).toString()); }
  return <section>
    <div className={s.titulo}><h2>Reportes de la plataforma</h2></div>
    <form className={s.rangoReporte} onSubmit={enviar} aria-label="Rango del reporte">
      <label>Desde <input type="date" value={rango.desde} max={rango.hasta} onChange={e => setRango(r => ({ ...r, desde: e.target.value }))}/></label>
      <label>Hasta <input type="date" value={rango.hasta} min={rango.desde} onChange={e => setRango(r => ({ ...r, hasta: e.target.value }))}/></label>
      <button className={s.primario}>Ver reporte</button>
    </form>
    {!datos ? <p role="status">Cargando reporte…</p> : <table className={s.tabla}><caption>Ventas por comercio</caption>
      <thead><tr><th scope="col">Comercio</th><th scope="col">Pedidos</th><th scope="col">Productos</th><th scope="col">Comisión estimada</th></tr></thead>
      <tbody>{datos.comercios.map(c => <tr key={c.comercio}><th scope="row">{c.nombre}</th><td>{c.pedidos}</td><td>{soles(c.productosCentimos)}</td><td>{soles(c.comisionCentimos)}</td></tr>)}</tbody>
      <tfoot><tr><th scope="row">Total de la plataforma</th><td>{datos.totales.pedidos}</td><td>{soles(datos.totales.productosCentimos)}</td><td>{soles(datos.totales.comisionCentimos)}</td></tr></tfoot>
    </table>}
    {datos?.envioGratis && <p data-testid="costo-envio-gratis">Envío gratis pagado por la plataforma: <b>{soles(datos.envioGratis.costoCentimos)}</b> en {datos.envioGratis.pedidos} pedido(s) entregados.</p>}
    {datos?.envios && <p data-testid="reporte-envios">Envíos punto a punto entregados: <b>{datos.envios.envios}</b> · cobrado {soles(datos.envios.cobradoCentimos)} · ingreso de la plataforma {soles(datos.envios.plataformaCentimos)}.</p>}
  </section>;
}
