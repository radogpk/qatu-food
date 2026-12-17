"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";

type Resena = { id: string; comercio: string; sede: string; comida: number; reparto: number | null; aliado: string | null;
  comentario: string | null; respuesta: string | null; creadaEn: string; oculta: boolean; motivo: string | null };
type Listado = { resenas: Resena[]; aliados: { aliado: string; total: number; promedio: number }[] };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;

const estrellas = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

function Moderar({ r, api, alError, alHecho }: { r: Resena; api: Api; alError: (e: unknown) => void; alHecho: (m: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const motivo = String(new FormData(e.currentTarget).get("motivo") ?? "");
    try {
      await api(`resenas/${encodeURIComponent(r.id)}/moderacion`, "POST", { oculta: !r.oculta, motivo });
      setAbierto(false); alHecho(r.oculta ? "Reseña visible otra vez." : "Reseña oculta.");
    } catch (err) { alError(err); }
  }
  if (!abierto) return <div className={s.botones}><button type="button" className={s.secundario} onClick={() => setAbierto(true)}>{r.oculta ? "Volver a mostrar" : "Ocultar"}</button></div>;
  return <form className={s.confirmar} onSubmit={enviar} aria-label={(r.oculta ? "Mostrar" : "Ocultar") + " reseña de " + r.comercio}>
    <label>Motivo (queda en la auditoría)<input name="motivo" required minLength={5} maxLength={200}/></label>
    <div className={s.botones}><button className={s.primario}>{r.oculta ? "Mostrar" : "Ocultar"}</button>
      <button type="button" className={s.secundario} onClick={() => setAbierto(false)}>Volver</button></div>
  </form>;
}

/** 018 · Reseñas de toda la plataforma, promedio del reparto por aliado y moderación con motivo. */
export function ResenasAdmin({ api, alError, alAviso }: { api: Api; alError: (e: unknown) => void; alAviso: (m: string) => void }) {
  const [datos, setDatos] = useState<Listado | null>(null);
  const cargar = useCallback(async () => { try { setDatos(await api<Listado>("resenas")); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void cargar(); }, [cargar]);
  const hecho = (m: string) => { alAviso(m); void cargar(); };
  return <section>
    <div className={s.titulo}><h2>Reseñas</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
    {datos && datos.aliados.length > 0 && <p className={s.aux}>Reparto por aliado: {datos.aliados.map(a => `${a.aliado} ${a.promedio.toLocaleString("es-PE")} de 5 (${a.total})`).join(" · ")}</p>}
    {!datos ? <p role="status">Cargando reseñas…</p>
      : datos.resenas.length === 0 ? <p className={s.vacio}>Todavía no hay reseñas.</p>
        : <div className={s.rejilla}>{datos.resenas.map(r => <article key={r.id} className={s.pedido} aria-label={"Reseña de " + r.comercio}>
          <header className={s.fila}><div><h3>{r.comercio}</h3><span className={s.aux}>{r.sede} · {new Date(r.creadaEn).toLocaleString("es-PE", { timeZone: "America/Lima" })}</span></div>
            <span className={s.estado}>{r.oculta ? "oculta" : "visible"}</span></header>
          <p>Comida {estrellas(r.comida)}{r.reparto ? ` · Reparto ${estrellas(r.reparto)} (${r.aliado})` : ""}</p>
          {r.comentario && <p className={s.textoLibre}>«{r.comentario}»</p>}
          {r.respuesta && <p className={s.textoLibre}><b>Respuesta:</b> {r.respuesta}</p>}
          {r.oculta && r.motivo && <p className={s.aux}>Motivo: {r.motivo}</p>}
          <Moderar r={r} api={api} alError={alError} alHecho={hecho}/>
        </article>)}</div>}
  </section>;
}
