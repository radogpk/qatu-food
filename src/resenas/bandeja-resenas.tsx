"use client";
import { MARCA } from '../marca';

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../app/gestion/panel.module.css";

export type ResenaComercio = { referencia: string; sede: string; comida: number; reparto: number | null; comentario: string | null;
  creadaEn: string; respuesta: string | null; respondidaEn: string | null; oculta: boolean };

const estrellas = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);
const fecha = (iso: string) => new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" }).format(new Date(iso));

function Resena({ r, responder }: { r: ResenaComercio; responder: (ref: string, texto: string) => Promise<boolean> }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault(); setEnviando(true);
    if (await responder(r.referencia, texto)) { setAbierto(false); setTexto(""); }
    setEnviando(false);
  }
  return <article className={s.pedido} aria-label={"Reseña del pedido " + r.referencia}>
    <header className={s.fila}><div><h3>{r.referencia}</h3><span className={s.aux}>{fecha(r.creadaEn)} · {r.sede}</span></div>
      <span className={s.estado}>{r.oculta ? `oculta por ${MARCA.nombre}` : r.respuesta ? "respondida" : "sin respuesta"}</span></header>
    <p><span aria-label={`Comida: ${r.comida} de 5`}>Comida {estrellas(r.comida)}</span>{r.reparto && <span aria-label={`Reparto: ${r.reparto} de 5`}> · Reparto {estrellas(r.reparto)}</span>}</p>
    {r.comentario && <p className={s.textoLibre}>«{r.comentario}»</p>}
    {r.respuesta
      ? <div className={s.division}><p className={s.textoLibre}><b>Tu respuesta:</b> {r.respuesta}</p></div>
      : !abierto
        ? <div className={s.botones}><button type="button" className={s.primario} onClick={() => setAbierto(true)}>Responder</button></div>
        : <form className={s.confirmar} onSubmit={enviar} aria-label={"Respuesta a la reseña " + r.referencia}>
          <label>Respuesta pública
            <textarea required minLength={3} maxLength={280} rows={3} value={texto} onChange={e => setTexto(e.target.value)}/>
          </label>
          <p className={s.aux}>Se publica junto a la opinión y no se puede editar. No incluyas celulares, correos ni enlaces.</p>
          <div className={s.botones}><button className={s.primario} disabled={enviando}>Publicar respuesta</button>
            <button type="button" className={s.secundario} onClick={() => setAbierto(false)}>Volver</button></div>
        </form>}
  </article>;
}

/** 018 · Reseñas del comercio en /gestion, con respuesta pública única. */
export function BandejaResenas({ cargar, responder, alError }: {
  cargar: () => Promise<{ resenas: ResenaComercio[] }>;
  responder: (referencia: string, respuesta: string) => Promise<unknown>;
  alError: (e: unknown) => void;
}) {
  const [lista, setLista] = useState<ResenaComercio[] | null>(null);
  const [aviso, setAviso] = useState("");
  const recargar = useCallback(async () => {
    try { setLista((await cargar()).resenas); } catch (e) { alError(e); }
  }, [cargar, alError]);
  useEffect(() => { void recargar(); }, [recargar]);
  async function contestar(referencia: string, respuesta: string) {
    setAviso("");
    try { await responder(referencia, respuesta); setAviso(`Respuesta publicada en la reseña de ${referencia}.`); await recargar(); return true; }
    catch (e) { alError(e); return false; }
  }
  const visibles = (lista ?? []).filter(r => !r.oculta);
  const promedio = visibles.length ? visibles.reduce((t, r) => t + r.comida, 0) / visibles.length : null;
  return <section>
    <div className={s.titulo}><h2>Reseñas</h2><button className={s.secundario} onClick={() => void recargar()}>Actualizar</button></div>
    {aviso && <p role="status" className={s.aviso}>{aviso}</p>}
    {promedio !== null && <p className={s.aux}>Promedio de la comida: {promedio.toLocaleString("es-PE", { maximumFractionDigits: 1 })} de 5 en {visibles.length} reseñas visibles.</p>}
    {!lista ? <p role="status">Cargando reseñas…</p>
      : lista.length === 0 ? <p className={s.vacio}>Todavía no hay reseñas.</p>
        : <div className={s.rejilla}>{lista.map(r => <Resena key={r.referencia} r={r} responder={contestar}/>)}</div>}
    <p className={`${s.aux} ${s.notaPie}`}>Los compradores califican sus pedidos recogidos o entregados hasta 14 días después. La web muestra el promedio desde 3 reseñas.</p>
  </section>;
}
