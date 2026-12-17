"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../app/gestion/panel.module.css";

export type HojaListada = {
  numero: string; tipo: "reclamo" | "queja"; consumidor: { nombre: string; documentoTipo: string; documentoNumero: string; email: string; telefono: string | null };
  bienTipo: string; montoCentimos: number | null; descripcionBien: string; pedidoReferencia: string | null; detalle: string; pedido: string;
  registradaEl: string; venceEl: string; respuesta: string | null; respondidaEl: string | null; sede: string | null;
  diasHabilesRestantes: number | null; estado: "pendiente" | "por vencer" | "vencida" | "respondida";
};
export type ListadoHojas = { hojas: HojaListada[]; alertas: number };

const fecha = (dia: string) => new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(dia + "T12:00:00Z"));
const soles = (c: number) => "S/ " + (c / 100).toFixed(2);

function plazo(h: HojaListada) {
  if (h.estado === "respondida") return `Respondida el ${h.respondidaEl}`;
  const n = h.diasHabilesRestantes ?? 0;
  if (n < 0) return `Vencida hace ${-n} ${n === -1 ? "día hábil" : "días hábiles"} (vencía el ${fecha(h.venceEl)})`;
  if (n === 0) return `Vence hoy, ${fecha(h.venceEl)}`;
  return `Quedan ${n} ${n === 1 ? "día hábil" : "días hábiles"} · vence el ${fecha(h.venceEl)}`;
}

function Hoja({ hoja, responder }: { hoja: HojaListada; responder: (numero: string, respuesta: string) => Promise<boolean> }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const urgente = hoja.estado === "vencida" || hoja.estado === "por vencer";
  async function enviar(e: FormEvent) {
    e.preventDefault(); setEnviando(true);
    if (await responder(hoja.numero, texto)) { setAbierto(false); setTexto(""); }
    setEnviando(false);
  }
  return <article className={s.pedido} aria-label={"Hoja " + hoja.numero}>
    <header className={s.fila}><div><h3>{hoja.numero}</h3><span className={s.aux}>{hoja.tipo === "reclamo" ? "Reclamo" : "Queja"} · registrada {hoja.registradaEl}{hoja.sede ? " · " + hoja.sede : ""}</span></div>
      <span className={urgente ? s.contador : s.estado}>{hoja.estado}</span></header>
    <p className={urgente ? s.contador : s.aux}>{plazo(hoja)}</p>
    <p><b>{hoja.consumidor.nombre}</b> · {hoja.consumidor.documentoTipo} {hoja.consumidor.documentoNumero}</p>
    <details className={s.detalle}><summary>Ver hoja completa</summary>
      <p className={s.aux}>{hoja.consumidor.email}{hoja.consumidor.telefono ? " · " + hoja.consumidor.telefono : ""}</p>
      <p><b>{hoja.bienTipo === "producto" ? "Producto" : "Servicio"}:</b> {hoja.descripcionBien}{hoja.montoCentimos != null ? " · " + soles(hoja.montoCentimos) : ""}{hoja.pedidoReferencia ? " · " + hoja.pedidoReferencia : ""}</p>
      <p className={s.textoLibre}><b>Detalle:</b> {hoja.detalle}</p>
      <p className={s.textoLibre}><b>Pedido del consumidor:</b> {hoja.pedido}</p>
    </details>
    {hoja.respuesta
      ? <div className={s.division}><p className={s.textoLibre}><b>Respuesta:</b> {hoja.respuesta}</p></div>
      : !abierto
        ? <div className={s.botones}><button type="button" className={s.primario} onClick={() => setAbierto(true)}>Responder</button></div>
        : <form className={s.confirmar} onSubmit={enviar} aria-label={"Respuesta a la hoja " + hoja.numero}>
          <label>Respuesta al consumidor
            <textarea required minLength={10} maxLength={3000} rows={5} value={texto} onChange={e => setTexto(e.target.value)}/>
          </label>
          <p className={s.aux}>La respuesta se registra una sola vez y no se puede editar. Se guarda una copia para el consumidor.</p>
          <div className={s.botones}><button className={s.primario} disabled={enviando}>Enviar respuesta</button>
            <button type="button" className={s.secundario} onClick={() => setAbierto(false)}>Volver</button></div>
        </form>}
  </article>;
}

/** Bandeja del Libro de Reclamaciones: comercio (gestión) o AYP (administración). */
export function BandejaReclamaciones({ titulo, cargar, responder, alError, alCambiar }: {
  titulo: string;
  cargar: () => Promise<ListadoHojas>;
  responder: (numero: string, respuesta: string) => Promise<unknown>;
  alError: (e: unknown) => void;
  alCambiar?: (listado: ListadoHojas) => void;
}) {
  const [listado, setListado] = useState<ListadoHojas | null>(null);
  const [filtro, setFiltro] = useState("Por atender");
  const [aviso, setAviso] = useState("");
  const recargar = useCallback(async () => {
    try { const l = await cargar(); setListado(l); alCambiar?.(l); } catch (e) { alError(e); }
  }, [cargar, alError, alCambiar]);
  useEffect(() => { void recargar(); }, [recargar]);
  async function contestar(numero: string, respuesta: string) {
    setAviso("");
    try { await responder(numero, respuesta); setAviso(`Respuesta registrada en la hoja ${numero}.`); await recargar(); return true; }
    catch (e) { alError(e); await recargar(); return false; }
  }
  const hojas = (listado?.hojas ?? []).filter(h => filtro === "Todas" || (filtro === "Respondidas") === (h.estado === "respondida"));
  const urgentes = (listado?.hojas ?? []).filter(h => h.estado === "vencida" || h.estado === "por vencer");
  return <section>
    <div className={s.titulo}><h2>{titulo}</h2><button className={s.secundario} onClick={() => void recargar()}>Actualizar</button></div>
    {aviso && <p role="status" className={s.aviso}>{aviso}</p>}
    {urgentes.length > 0 && <div role="alert" className={s.plazoAlerta}>
      <p><strong>{urgentes.length === 1 ? "1 hoja requiere respuesta pronto" : urgentes.length + " hojas requieren respuesta pronto"}</strong></p>
      <p>{urgentes.map(h => `${h.numero} (${h.estado})`).join(", ")}. El plazo legal es de 15 días hábiles improrrogables.</p>
    </div>}
    <div className={s.filtros}>{["Por atender", "Respondidas", "Todas"].map(f => <button key={f} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{f}</button>)}</div>
    {!listado ? <p role="status">Cargando hojas…</p>
      : hojas.length === 0 ? <p className={s.vacio}>{filtro === "Por atender" ? "No hay hojas por atender." : "No hay hojas en esta vista."}</p>
        : <div className={s.rejilla}>{hojas.map(h => <Hoja key={h.numero} hoja={h} responder={contestar}/>)}</div>}
    <p className={`${s.aux} ${s.notaPie}`}>Las hojas se conservan al menos dos años y no se pueden borrar ni modificar desde el sistema.</p>
  </section>;
}
