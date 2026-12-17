"use client";
import { MARCA } from '../../marca';

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "./panel.module.css";

type Fila = { nombre: string; pedidos: number; productosCentimos: number; enviosCentimos: number; comisionCentimos: number; ticketPromedioCentimos: number };
export type Reporte = { desde: string; hasta: string; sede: string | null; anulados: number; totales: Omit<Fila, "nombre">;
  porDia: Fila[]; porCanal: Fila[]; porModalidad: Fila[]; porMedio: Fila[]; platos: { nombre: string; unidades: number; centimos: number }[] };

export const soles = (c: number) => "S/ " + (c / 100).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());

function Tabla({ titulo, leyenda, filas }: { titulo: string; leyenda: string; filas: Fila[] }) {
  if (!filas.length) return null;
  return <table className={s.tabla}><caption>{leyenda}</caption>
    <thead><tr><th scope="col">{titulo}</th><th scope="col">Pedidos</th><th scope="col">Productos</th><th scope="col">Envíos</th></tr></thead>
    <tbody>{filas.map(f => <tr key={f.nombre}><th scope="row">{f.nombre}</th><td>{f.pedidos}</td><td>{soles(f.productosCentimos)}</td><td>{soles(f.enviosCentimos)}</td></tr>)}</tbody>
  </table>;
}

/** 019 · Reportes de ventas del comercio (solo dueño) con descarga CSV. */
export function ReportesComercio({ cargar, alError }: { cargar: (consulta: string) => Promise<Reporte>; alError: (e: unknown) => void }) {
  const [rango, setRango] = useState({ desde: hoy(), hasta: hoy() });
  const [datos, setDatos] = useState<Reporte | null>(null);
  const consulta = new URLSearchParams(rango).toString();
  const leer = useCallback(async (q: string) => { try { setDatos(await cargar(q)); } catch (e) { alError(e); } }, [cargar, alError]);
  useEffect(() => { void leer(new URLSearchParams({ desde: hoy(), hasta: hoy() }).toString()); }, [leer]);
  function enviar(e: FormEvent) { e.preventDefault(); void leer(consulta); }
  const t = datos?.totales;
  return <section>
    <div className={s.titulo}><h2>Reportes de ventas</h2></div>
    <form className={s.rangoReporte} onSubmit={enviar} aria-label="Rango del reporte">
      <label>Desde <input type="date" value={rango.desde} max={rango.hasta} onChange={e => setRango(r => ({ ...r, desde: e.target.value }))}/></label>
      <label>Hasta <input type="date" value={rango.hasta} min={rango.desde} onChange={e => setRango(r => ({ ...r, hasta: e.target.value }))}/></label>
      <button className={s.primario}>Ver reporte</button>
      <a className={s.enlace} href={"/api/v1/gestion/reportes.csv?" + consulta} download>Descargar CSV</a>
    </form>
    {!datos || !t ? <p role="status">Cargando reporte…</p> : <>
      <dl className={s.resumenCifras} aria-label="Totales del rango">
        <div><dt>Pedidos cerrados</dt><dd data-testid="reporte-pedidos">{t.pedidos}</dd></div>
        <div><dt>Ventas de productos</dt><dd data-testid="reporte-ventas">{soles(t.productosCentimos)}</dd></div>
        <div><dt>Envíos cobrados</dt><dd>{soles(t.enviosCentimos)}</dd></div>
        <div><dt>Ticket promedio</dt><dd>{soles(t.ticketPromedioCentimos)}</dd></div>
        <div><dt>Comisión estimada de {MARCA.nombre}</dt><dd>{soles(t.comisionCentimos)}</dd></div>
        <div><dt>Cancelados o rechazados</dt><dd>{datos.anulados}</dd></div>
      </dl>
      {t.pedidos === 0 ? <p className={s.vacio}>No hay pedidos cerrados en este rango.</p> : <>
        <Tabla titulo="Día" leyenda="Ventas por día" filas={datos.porDia}/>
        <Tabla titulo="Canal" leyenda="Ventas por canal" filas={datos.porCanal}/>
        <Tabla titulo="Modalidad" leyenda="Ventas por modalidad" filas={datos.porModalidad}/>
        <Tabla titulo="Medio de pago" leyenda="Ventas por medio de pago" filas={datos.porMedio}/>
        <table className={s.tabla}><caption>Platos más vendidos</caption>
          <thead><tr><th scope="col">Plato</th><th scope="col">Unidades</th><th scope="col">Importe</th></tr></thead>
          <tbody>{datos.platos.map(p => <tr key={p.nombre}><th scope="row">{p.nombre}</th><td>{p.unidades}</td><td>{soles(p.centimos)}</td></tr>)}</tbody>
        </table></>}
    </>}
    <p className={`${s.aux} ${s.notaPie}`}>Cuenta pedidos recogidos o entregados por su fecha de cierre (hora de Lima), hasta 92 días. El CSV no incluye datos del comprador.</p>
  </section>;
}
