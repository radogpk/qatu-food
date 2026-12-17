"use client";

import { useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";

type Ciudad = { slug: string; nombre: string; region: string; activa: boolean };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;

/** 023 · Ciudades: una nueva nace en preparación; se activa cuando tiene comercios listos. */
export function CiudadesAdmin({ api, ciudades, alError, alAviso, alCambiar }: {
  api: Api; ciudades: Ciudad[]; alError: (e: unknown) => void; alAviso: (t: string) => void; alCambiar: () => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  async function hacer(tarea: () => Promise<unknown>, aviso: string) {
    setOcupado(true); alAviso("");
    try { await tarea(); alAviso(aviso); await alCambiar(); return true; } catch (e) { alError(e); return false; } finally { setOcupado(false); }
  }
  function crear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const formulario = e.currentTarget, f = new FormData(formulario);
    void hacer(() => api("ciudades", "POST", { slug: f.get("slug"), nombre: f.get("nombre"), region: f.get("region") }), `Ciudad ${f.get("nombre")} creada en preparación.`)
      .then(ok => { if (ok) formulario.reset(); });
  }
  return <section>
    <div className={s.titulo}><h2>Ciudades</h2></div>
    <p className={s.aux}>El comprador elige entre las ciudades activas. Una ciudad en preparación recibe comercios y sedes, pero no aparece en la vitrina.</p>
    <ul className={s.lineas} aria-label="Ciudades de la plataforma">{ciudades.map(c => <li key={c.slug}>
      <b>{c.nombre}</b> · {c.region} · {c.slug} · {c.activa ? "Activa" : "En preparación"}
      <div className={s.botones}><button className={s.secundario} disabled={ocupado}
        onClick={() => void hacer(() => api("ciudades/" + c.slug, "PATCH", { activa: !c.activa }), `${c.nombre} ${c.activa ? "desactivada" : "activa"}.`)}>
        {c.activa ? "Desactivar " : "Activar "}{c.nombre}</button></div>
    </li>)}</ul>
    <form className={s.rangoReporte} onSubmit={crear} aria-label="Nueva ciudad">
      <label>Identificador<input name="slug" required pattern="[a-z][a-z\-]{1,28}[a-z]" autoCapitalize="none" placeholder="huanta"/></label>
      <label>Nombre<input name="nombre" required minLength={2} maxLength={60} placeholder="Huanta"/></label>
      <label>Región<input name="region" required minLength={2} maxLength={60} defaultValue="Ayacucho"/></label>
      <button className={s.primario} disabled={ocupado}>Crear ciudad</button>
    </form>
  </section>;
}
