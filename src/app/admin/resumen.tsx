"use client";

import { useCallback, useEffect, useState } from "react";
import s from "../gestion/panel.module.css";
import { soles } from "../gestion/reportes";
import { IconoPanel } from "../gestion/iconos";

type Resumen = {
  pedidos: { total: number; enCurso: number; porAceptar: number; cerrados: number; cancelados: number; ventasCentimos: number; comisionCentimos: number };
  semana: { fecha: string; ventasCentimos: number; pedidos: number }[];
  comercios: { publicados: number; total: number; sedes: number };
  reparto: { aliados: number; enTurno: number; viajesEnCurso: number; entregadosHoy: number };
  envios: { hoy: number; enCurso: number };
  envioGratisHoyCentimos: number; reclamacionesAbiertas: number;
};
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;
const dia = (f: string) => new Intl.DateTimeFormat("es-PE", { weekday: "short", timeZone: "UTC" }).format(new Date(f + "T12:00:00Z")).replace(".", "");

/** 028 · Resumen del día para el equipo de la plataforma: pedidos, ventas, reparto, Envíos y pendientes. Sin datos de compradores. */
export function ResumenAdmin({ api, alError, ir }: { api: Api; alError: (e: unknown) => void; ir: (vista: "Reclamaciones" | "Reparto" | "Envíos" | "Comercios") => void }) {
  const [r, setR] = useState<Resumen | null>(null);
  const cargar = useCallback(async () => { try { setR(await api<Resumen>("resumen")); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void cargar(); const id = setInterval(() => { if (!document.hidden) void cargar(); }, 30_000); return () => clearInterval(id); }, [cargar]);
  if (!r) return <p role="status">Leyendo el resumen…</p>;
  const max = Math.max(1, ...r.semana.map(d => d.ventasCentimos));
  const pendientes = [
    r.pedidos.porAceptar > 0 && { texto: `${r.pedidos.porAceptar} ${r.pedidos.porAceptar === 1 ? "pedido espera" : "pedidos esperan"} que el comercio lo acepte`, vista: null },
    r.reclamacionesAbiertas > 0 && { texto: `${r.reclamacionesAbiertas} ${r.reclamacionesAbiertas === 1 ? "reclamación sin respuesta" : "reclamaciones sin respuesta"}`, vista: "Reclamaciones" as const },
    r.reparto.aliados > 0 && r.reparto.enTurno === 0 && { texto: "Ningún repartidor está en turno: el delivery no se ofrece", vista: "Reparto" as const },
  ].filter(Boolean) as { texto: string; vista: "Reclamaciones" | "Reparto" | null }[];
  return <section aria-labelledby="titulo-resumen">
    <div className={s.titulo}><h2 id="titulo-resumen">Resumen de hoy</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
    <dl className={s.kpis} aria-label="Indicadores de hoy">
      <div data-tono="tinta"><dt>Ventas de hoy</dt><dd>{soles(r.pedidos.ventasCentimos)}</dd><p>{r.pedidos.total} {r.pedidos.total === 1 ? "pedido" : "pedidos"}</p></div>
      <div data-tono="arcilla"><dt>Comisión de hoy</dt><dd>{soles(r.pedidos.comisionCentimos)}</dd><p>Envío gratis pagado: {soles(r.envioGratisHoyCentimos)}</p></div>
      <div data-tono="ocre"><dt>En curso</dt><dd>{r.pedidos.enCurso}</dd><p>{r.pedidos.porAceptar} por aceptar</p></div>
      <div data-tono="hoja"><dt>Cerrados</dt><dd>{r.pedidos.cerrados}</dd><p>{r.pedidos.cancelados} cancelados o rechazados</p></div>
    </dl>
    {pendientes.length > 0 && <div className={s.alerta} role="status"><p><IconoPanel tipo="alerta" size={18}/> <strong>Requiere atención</strong></p>
      <ul className={s.listaPendientes}>{pendientes.map(p => <li key={p.texto}>{p.texto}{p.vista && <> · <button className={s.enlaceBoton} onClick={() => ir(p.vista!)}>Ver {p.vista.toLowerCase()}</button></>}</li>)}</ul></div>}
    <figure className={s.grafico}>
      <figcaption><b>Ventas de los últimos 7 días</b><span className={s.aux}>Productos de pedidos no cancelados</span></figcaption>
      <ol aria-label="Ventas por día">{r.semana.map((d, i) => <li key={d.fecha} data-hoy={i === r.semana.length - 1 || undefined}>
        <span className={s.barraValor}>{d.ventasCentimos ? soles(d.ventasCentimos).replace("S/ ", "") : "—"}</span>
        <span className={s.barra} style={{ blockSize: `${Math.max(3, (d.ventasCentimos / max) * 100)}%` }} aria-hidden="true"/>
        <span className={s.barraDia}>{i === r.semana.length - 1 ? "hoy" : dia(d.fecha)}</span>
        <span className={s.oculto}>{d.fecha}: {soles(d.ventasCentimos)} en {d.pedidos} pedidos</span>
      </li>)}</ol>
    </figure>
    <div className={s.tarjetasResumen}>
      <article><IconoPanel tipo="comercios"/><div><h3>Comercios</h3><p><b>{r.comercios.publicados}</b> publicados de {r.comercios.total} · {r.comercios.sedes} sedes</p>
        <button className={s.enlaceBoton} onClick={() => ir("Comercios")}>Ver comercios</button></div></article>
      <article><IconoPanel tipo="moto"/><div><h3>Reparto</h3><p><b>{r.reparto.enTurno}</b> de {r.reparto.aliados} en turno · {r.reparto.viajesEnCurso} viajes en curso · {r.reparto.entregadosHoy} entregados hoy</p>
        <button className={s.enlaceBoton} onClick={() => ir("Reparto")}>Ver reparto</button></div></article>
      <article><IconoPanel tipo="paquete"/><div><h3>Envíos</h3><p><b>{r.envios.hoy}</b> hoy · {r.envios.enCurso} en curso</p>
        <button className={s.enlaceBoton} onClick={() => ir("Envíos")}>Ver envíos</button></div></article>
    </div>
  </section>;
}
