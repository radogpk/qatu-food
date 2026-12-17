"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";

// 029 · Repartidores de todos los operadores: estado, alta, suspensión y baja (auditadas), alertas sin repartidor y cuadre del día.
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;
type Repartidor = { id: string; operador: string; usuario: string | null; nombre: string; celular: string | null; vehiculo: string; placa: string | null;
  documento: string | null; cuenta: string; capacidad: number; carga: number; estado: string };
type Datos = { repartidores: Repartidor[]; operadores: { id: string; activo: boolean; enTurno: boolean; plazoS: number }[];
  sinRepartidor: { tipo: string; referencia: string; operador: string; comercio: string; desde: string }[];
  cuadre: { fecha: string; repartidores: { id: string | null; nombre: string; viajes: number; envios: number; gananciaCentimos: number; efectivoCentimos: number; recibidoCentimos: number | null }[] } };
const soles = (c: number) => "S/ " + (c / 100).toFixed(2);
const hace = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000)) + " min";

export function RepartidoresAdmin({ api, alError, alAviso }: { api: Api; alError: (e: unknown) => void; alAviso: (m: string) => void }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [clave, setClave] = useState<{ usuario: string; claveTemporal: string } | null>(null);
  const [vehiculo, setVehiculo] = useState("moto");
  const [motivoDe, setMotivoDe] = useState<{ id: string; accion: "suspender" | "baja" } | null>(null);
  const cargar = useCallback(async () => { try { setDatos(await api<Datos>("repartidores")); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void cargar(); }, [cargar]);
  async function operar(tarea: () => Promise<unknown>, mensaje: string) {
    setOcupado(true);
    try { await tarea(); alAviso(mensaje); await cargar(); return true; } catch (e) { alError(e); return false; } finally { setOcupado(false); }
  }
  if (!datos) return <p role="status">Cargando repartidores…</p>;
  const vigentes = datos.repartidores.filter(r => r.cuenta !== "baja");
  return <section aria-labelledby="titulo-repartidores">
    <div className={s.titulo}><h2 id="titulo-repartidores">Repartidores</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
    {datos.sinRepartidor.length > 0 && <div role="alert" className={s.alerta}><p><strong>{datos.sinRepartidor.length} sin repartidor</strong></p>
      <ul>{datos.sinRepartidor.map(a => <li key={a.referencia}>{a.referencia} · {a.comercio} · {a.operador} · hace {hace(a.desde)}</li>)}</ul></div>}
    <dl className={s.kpis} aria-label="Repartidores ahora">
      <div data-tono="hoja"><dt>Disponibles</dt><dd>{vigentes.filter(r => r.estado === "disponible").length}</dd></div>
      <div data-tono="ocre"><dt>En viaje</dt><dd>{vigentes.filter(r => r.estado === "en viaje").length}</dd></div>
      <div><dt>No disponibles</dt><dd>{vigentes.filter(r => r.estado === "no disponible").length}</dd></div>
      <div><dt>Suspendidos</dt><dd>{vigentes.filter(r => r.estado === "suspendido").length}</dd></div>
    </dl>
    <div className={s.tablaDesplazable}><table className={s.tabla}>
      <caption>Cuentas de repartidor por operador · documento enmascarado</caption>
      <thead><tr><th scope="col">Repartidor</th><th scope="col">Operador</th><th scope="col">Estado</th><th scope="col">Carga</th><th scope="col">Acciones</th></tr></thead>
      <tbody>{datos.repartidores.map(r => <tr key={r.id}>
        <th scope="row">{r.nombre}<br/><small>{r.vehiculo}{r.placa ? " · " + r.placa : ""}{r.documento ? " · " + r.documento : ""}</small></th>
        <td>{r.operador}</td><td><span className={s.chipEstado} data-estado={r.estado}>{r.estado}</span></td><td>{r.cuenta === "baja" ? "—" : r.carga + "/" + r.capacidad}</td>
        <td>{r.cuenta === "baja" ? "—" : <div className={s.botones}>
          {r.cuenta === "activo" ? <button className={s.secundario} disabled={ocupado} onClick={() => setMotivoDe({ id: r.id, accion: "suspender" })} aria-label={"Suspender a " + r.nombre}>Suspender</button>
            : <button className={s.secundario} disabled={ocupado} aria-label={"Reactivar a " + r.nombre}
              onClick={() => void operar(() => api("repartidores/" + r.id, "PATCH", { accion: "reactivar" }), r.nombre + " reactivado.")}>Reactivar</button>}
          <button className={s.secundario} disabled={ocupado} onClick={() => setMotivoDe({ id: r.id, accion: "baja" })} aria-label={"Dar de baja a " + r.nombre}>Dar de baja</button></div>}</td>
      </tr>)}</tbody></table></div>
    {motivoDe && <form className={s.confirmar} aria-label="Motivo" onSubmit={e => { e.preventDefault();
      const motivo = String(new FormData(e.currentTarget).get("motivo") ?? "").trim();
      void operar(() => api("repartidores/" + motivoDe.id, "PATCH", { accion: motivoDe.accion, motivo }), motivoDe.accion === "baja" ? "Repartidor dado de baja." : "Repartidor suspendido.")
        .then(ok => { if (ok) setMotivoDe(null); }); }}>
      {motivoDe.accion === "baja" && <p className={s.aux}>La baja borra acceso, celular, documento y placa; queda el nombre para el historial.</p>}
      <label>Motivo ({motivoDe.accion === "baja" ? "baja" : "suspensión"})<input name="motivo" required maxLength={300}/></label>
      <div className={s.botones}><button className={s.primario} disabled={ocupado}>Confirmar</button><button type="button" className={s.secundario} onClick={() => setMotivoDe(null)}>Cancelar</button></div></form>}

    <h3>Alta de repartidor</h3>
    {clave && <p role="status" className={s.aviso}>Usuario <b>{clave.usuario}</b> · clave temporal <code>{clave.claveTemporal}</code>. Entrégala en persona; se muestra solo esta vez.</p>}
    <form className={s.ajustes} aria-label="Alta de repartidor" onSubmit={(e: FormEvent<HTMLFormElement>) => {
      e.preventDefault(); const form = e.currentTarget; const f = Object.fromEntries(new FormData(form));
      void operar(async () => {
        setClave(await api<{ usuario: string; claveTemporal: string }>("repartidores", "POST", { operador: f.operador, nombre: f.nombre, usuario: f.usuario, celular: f.celular,
          vehiculo, placa: f.placa || null, tipoDocumento: f.tipoDocumento, documento: f.documento, capacidad: Number(f.capacidad) }));
        form.reset();
      }, "Repartidor dado de alta.");
    }}>
      <label>Operador<select name="operador" required>{datos.operadores.map(o => <option key={o.id} value={o.id}>{o.id}</option>)}</select></label>
      <label>Nombre y apellido<input name="nombre" required maxLength={80} autoComplete="off"/></label>
      <label>Usuario<input name="usuario" required pattern="[a-z0-9][a-z0-9._\-]{2,39}" autoComplete="off"/></label>
      <label>Celular<input name="celular" required inputMode="numeric" pattern="9[0-9]{8}" autoComplete="off"/></label>
      <label>Vehículo<select value={vehiculo} onChange={e => setVehiculo(e.target.value)}><option value="moto">Moto</option><option value="bicicleta">Bicicleta</option>
        <option value="auto">Auto</option><option value="a pie">A pie</option></select></label>
      {(vehiculo === "moto" || vehiculo === "auto") && <label>Placa<input name="placa" required maxLength={10} autoComplete="off"/></label>}
      <label>Documento<select name="tipoDocumento" defaultValue="DNI"><option value="DNI">DNI</option><option value="CE">Carné de extranjería</option></select></label>
      <label>Número de documento<input name="documento" required maxLength={12} autoComplete="off"/></label>
      <label>Viajes a la vez<select name="capacidad" defaultValue="1"><option>1</option><option>2</option><option>3</option></select></label>
      <button className={s.primario} disabled={ocupado}>Dar de alta</button>
    </form>

    <h3>Cuadre de hoy por repartidor</h3>
    <div className={s.tablaDesplazable}><table className={s.tabla}>
      <caption>Del {datos.cuadre.fecha}: lo entregado por cada repartidor y el efectivo que rinde a su operador</caption>
      <thead><tr><th scope="col">Repartidor</th><th scope="col">Viajes</th><th scope="col">Envíos</th><th scope="col">Ganancia</th><th scope="col">Efectivo</th><th scope="col">Rendido</th></tr></thead>
      <tbody>{datos.cuadre.repartidores.filter(c => c.viajes + c.envios > 0).map(c => <tr key={c.id ?? "despacho"}>
        <th scope="row">{c.nombre}</th><td>{c.viajes}</td><td>{c.envios}</td><td>{soles(c.gananciaCentimos)}</td><td>{soles(c.efectivoCentimos)}</td>
        <td>{c.recibidoCentimos === null ? "pendiente" : soles(c.recibidoCentimos)}</td></tr>)}</tbody></table></div>
  </section>;
}
