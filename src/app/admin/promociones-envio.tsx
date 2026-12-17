"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";

type Promocion = { id: string; nombre: string; zona: string | null; desde: string; hasta: string; minimoCentimos: number;
  topeCentimos: number | null; presupuestoCentimos: number | null; activa: boolean; pedidos: number;
  comprometidoCentimos: number; costoCentimos: number };
type Datos = { promociones: Promocion[]; zonas: string[]; costoTotalCentimos: number };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);
const centimos = (f: FormData, k: string) => {
  const t = String(f.get(k) ?? "").trim().replace(",", ".");
  return t === "" ? null : Math.round(Number(t) * 100);
};
const hoyLima = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());

/** 027 · Envío gratis como promoción de la plataforma: Qatu Food paga el envío; el aliado cobra completo. */
export function PromocionesEnvio({ api, alError, alAviso }: { api: Api; alError: (e: unknown) => void; alAviso: (m: string) => void }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cargar = useCallback(async () => { try { setDatos(await api<Datos>("promociones")); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void cargar(); }, [cargar]);
  async function operar(tarea: () => Promise<unknown>, mensaje: string) {
    setOcupado(true);
    try { await tarea(); alAviso(mensaje); await cargar(); } catch (e) { alError(e); } finally { setOcupado(false); }
  }
  if (!datos) return <p role="status">Cargando las promociones…</p>;
  return <section aria-labelledby="titulo-promociones">
    <div className={s.titulo}><h2 id="titulo-promociones">Envío gratis</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
    <p className={s.aux}>La plataforma paga el envío: el comprador ve «Envío gratis», el aliado cobra su tarifa completa y el comercio no recibe descuento.
      El costo de cada pedido entregado pasa a la caja como gasto promocional al cerrar la liquidación.</p>
    <p><b>Costo acumulado (pedidos entregados): {soles(datos.costoTotalCentimos)}</b></p>
    {datos.promociones.length === 0 ? <p className={s.vacio}>Aún no hay promociones.</p>
      : <ul className={s.lineas} aria-label="Promociones de envío gratis">{datos.promociones.map(p => <li key={p.id}>
        <span><b>{p.nombre}</b> · {p.zona ?? "todas las zonas"} · del {p.desde} al {p.hasta}
          {p.minimoCentimos ? ` · pedido mínimo ${soles(p.minimoCentimos)}` : ""}
          {p.topeCentimos ? ` · hasta ${soles(p.topeCentimos)} por pedido` : " · envío completo"}
          {p.presupuestoCentimos ? ` · presupuesto ${soles(p.presupuestoCentimos)}` : ""}
          {` · ${p.pedidos} pedido(s), comprometido ${soles(p.comprometidoCentimos)}, costo ${soles(p.costoCentimos)}`}
          {p.activa ? "" : " · pausada"}</span>
        <button className={s.secundario} disabled={ocupado} onClick={() => void operar(() => api("promociones/" + p.id, "PATCH", { activa: !p.activa }),
          `Promoción ${p.nombre} ${p.activa ? "pausada" : "activada"}.`)}>{p.activa ? "Pausar" : "Activar"} {p.nombre}</button>
      </li>)}</ul>}
    <form className={s.ajustes} aria-label="Nueva promoción de envío gratis" onSubmit={(e: FormEvent<HTMLFormElement>) => {
      e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
      void operar(async () => {
        await api("promociones", "POST", { nombre: String(f.get("nombre") ?? ""), zona: String(f.get("zona") ?? "") || null,
          desde: String(f.get("desde")), hasta: String(f.get("hasta")), minimoCentimos: centimos(f, "minimo") ?? 0,
          topeCentimos: centimos(f, "tope"), presupuestoCentimos: centimos(f, "presupuesto") });
        form.reset();
      }, "Promoción creada y activa.");
    }}>
      <label>Nombre<input name="nombre" required minLength={2} maxLength={60} placeholder="Envío gratis de lanzamiento"/></label>
      <label>Zona<select name="zona" defaultValue=""><option value="">Todas las zonas</option>{datos.zonas.map(z => <option key={z}>{z}</option>)}</select></label>
      <label>Desde<input name="desde" type="date" required defaultValue={hoyLima()}/></label>
      <label>Hasta<input name="hasta" type="date" required defaultValue={hoyLima()}/></label>
      <label>Pedido mínimo (S/)<input name="minimo" inputMode="decimal" placeholder="0"/></label>
      <label>Tope por pedido (S/, vacío = envío completo)<input name="tope" inputMode="decimal"/></label>
      <label>Presupuesto total (S/, vacío = sin tope)<input name="presupuesto" inputMode="decimal"/></label>
      <button className={s.secundario} disabled={ocupado}>Crear promoción</button>
    </form>
  </section>;
}
