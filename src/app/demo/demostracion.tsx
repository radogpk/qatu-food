"use client";

import { useEffect, useState } from "react";
import { MARCA } from "../../marca";
import { IconoPanel, type IconoPanel as TipoIcono } from "../gestion/iconos";
import s from "./demo.module.css";

// Cuentas FICTICIAS de la semilla local (db/seed y scripts/db.mjs). Esta página no existe sin QATU_DEMO=1.
type Entrada = { api: "gestion" | "operador" | "admin"; login: string; password: string; destino: string };
type Rol = { id: string; modo: string; app: string; nombre: string; detalle: string; icono: TipoIcono; tono: string; entrada?: Entrada; enlace?: string };
const CLAVE_LOCAL = "SoloLocal-001!";
const CLAVE_REPARTO = "RepartoLocal-029!";   // 029 · repartidores ficticios de la demostración
const ROLES: Rol[] = [
  { id: "comprador", modo: "Cliente", app: "Qatu Food", nombre: "Pedir delivery o recojo", detalle: "Vitrina, búsqueda, carrito, pago y seguimiento. Sin cuenta: entras como invitado.", icono: "pedidos", tono: "grana", enlace: "/" },
  { id: "envios", modo: "Cliente", app: "Qatu Food", nombre: "Enviar un paquete", detalle: "Envíos punto a punto por distancia, con tarifa provisional.", icono: "paquete", tono: "grana", enlace: "/envios" },
  { id: "web", modo: "Web del comercio", app: "Web propia", nombre: "Pollería Prueba", detalle: "La web directa del local con su carta, sin la vitrina de la plataforma.", icono: "tienda", tono: "papel", enlace: "/r/polleria?sede=A1" },
  { id: "dueno", modo: "Restaurante", app: "Qatu Food Socios", nombre: "Dueño", detalle: "Pedidos, carta, cierre, reportes, cupones, plan y configuración.", icono: "comercios", tono: "tinta", entrada: { api: "gestion", login: "dueno.a", password: CLAVE_LOCAL, destino: "/gestion" } },
  { id: "encargado", modo: "Restaurante", app: "Qatu Food Socios", nombre: "Encargado", detalle: "Acepta pedidos, pausa la sede y atiende el turno.", icono: "persona", tono: "tinta", entrada: { api: "gestion", login: "encargado.a", password: CLAVE_LOCAL, destino: "/gestion" } },
  { id: "cocina", modo: "Restaurante", app: "Qatu Food Socios", nombre: "Cocina", detalle: "Solo el tablero: en preparación y listo. Sin importes.", icono: "olla", tono: "tinta", entrada: { api: "gestion", login: "cocina.a", password: CLAVE_LOCAL, destino: "/gestion" } },
  { id: "despacho", modo: "Reparto", app: "Qatu Food Repartidor", nombre: "Despacho del operador", detalle: "Equipo de repartidores, ofertas automáticas, asignación manual, alertas y rendición del día.", icono: "comercios", tono: "naranja", entrada: { api: "operador", login: "operador.local", password: "AliadoLocal-002!", destino: "/aliado" } },
  { id: "rosa", modo: "Reparto", app: "Qatu Food Repartidor", nombre: "Repartidora Rosa", detalle: "Moto. Se pone disponible, recibe ofertas con 60 s para responder, recoge, entrega y rinde.", icono: "moto", tono: "naranja", entrada: { api: "operador", login: "rosa.reparto", password: CLAVE_REPARTO, destino: "/aliado" } },
  { id: "julio", modo: "Reparto", app: "Qatu Food Repartidor", nombre: "Repartidor Julio", detalle: "Moto. Si Rosa rechaza o no responde, la oferta pasa a él.", icono: "moto", tono: "naranja", entrada: { api: "operador", login: "julio.reparto", password: CLAVE_REPARTO, destino: "/aliado" } },
  { id: "nilda", modo: "Reparto", app: "Qatu Food Repartidor", nombre: "Repartidora Nilda", detalle: "Bicicleta. Recibe viajes cortos y Envíos cuando está disponible.", icono: "moto", tono: "naranja", entrada: { api: "operador", login: "nilda.reparto", password: CLAVE_REPARTO, destino: "/aliado" } },
  { id: "admin", modo: "Plataforma", app: "Administración", nombre: "Equipo Qatu Food", detalle: "Resumen del día, comercios, reparto, Envíos, reportes y reclamaciones.", icono: "grafico", tono: "hoja", entrada: { api: "admin", login: "admin.ayp", password: "AdminLocal-003!", destino: "/admin" } },
];
const PASOS: { titulo: string; detalle: string; rol: string; quien: string; destino?: string }[] = [
  { titulo: "El cliente pide", quien: "cliente", detalle: "Abre Pollería Prueba, agrega un plato y elige delivery con pago en efectivo. Guarda el enlace de seguimiento.", rol: "comprador", destino: "/vitrina/polleria" },
  { titulo: "El restaurante acepta", quien: "encargado", detalle: "Como encargado, el pedido aparece en «Nuevos». Acéptalo.", rol: "encargado" },
  { titulo: "Cocina prepara", quien: "cocina", detalle: "Como cocina, márcalo en preparación y luego listo.", rol: "cocina" },
  { titulo: "La repartidora acepta y entrega", quien: "repartidora Rosa", detalle: "Ponte «Disponible»: la oferta llega sola, con 60 s para responder (si la rechazas, pasa a Julio o Nilda). Acéptala, registra el recojo y la entrega con el cobro. Antes de recoger también podrías «Soltar viaje» con un motivo: el pedido sigue y pasa a otro.", rol: "rosa" },
  { titulo: "El despacho controla", quien: "despacho", detalle: "Mira el estado de Rosa, Julio y Nilda, reasigna un viaje a mano si hace falta y registra la rendición de Rosa: se queda con lo que ganó y rinde el resto. Abajo verás la liquidación del operador con las diferencias por repartidor, y en «Cambiar reglas» el tope de efectivo y el horario sin efectivo.", rol: "despacho" },
  { titulo: "El cliente califica", quien: "cliente", detalle: "Vuelve al enlace de seguimiento del paso 1: verás el pedido entregado y podrás dejar tu reseña.", rol: "comprador", destino: "/cuenta" },
  { titulo: "Liquidación", quien: "dueño", detalle: "Como dueño, revisa «Liquidaciones de reparto» y el cierre del día; la plataforma ve el resumen en Administración.", rol: "dueno", destino: "/gestion/liquidaciones" },
];
const RECORRIDO = "qatu-demo-recorrido";

async function entrar(e: Entrada) {
  const r = await fetch(`/api/v1/${e.api}/sesion`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: e.login, password: e.password }) });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "No se pudo entrar con la cuenta de prueba.");
}

export function Demostracion() {
  const [paso, setPaso] = useState(0);
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { setPaso(Number(sessionStorage.getItem(RECORRIDO) ?? 0) || 0); }, []);
  async function abrir(rol: Rol, destino?: string) {
    setOcupado(rol.id); setError("");
    try { if (rol.entrada) await entrar(rol.entrada); location.assign(destino ?? rol.entrada?.destino ?? rol.enlace ?? "/"); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo entrar."); setOcupado(""); }
  }
  function marcar(i: number) { sessionStorage.setItem(RECORRIDO, String(i)); setPaso(i); }
  const grupos = [...new Set(ROLES.map(r => r.modo))];
  return <main className={s.demo}>
    <header className={s.cabecera}>
      <span className={s.sello}>Solo en este equipo · datos ficticios</span>
      <h1>{MARCA.nombre} en todos sus modos</h1>
      <p>Entra con un clic a cada app con cuentas de prueba, o sigue el recorrido completo de un pedido.</p>
    </header>
    {error && <p role="alert" className={s.error}>{error}</p>}
    <section aria-labelledby="titulo-recorrido" className={s.recorrido}>
      <div className={s.tituloFila}><h2 id="titulo-recorrido">Recorrido guiado de un pedido</h2>
        {paso > 0 && <button className={s.reiniciar} onClick={() => marcar(0)}>Reiniciar recorrido</button>}</div>
      <ol>{PASOS.map((p, i) => {
        const rol = ROLES.find(r => r.id === p.rol)!;
        const estado = i < paso ? "hecho" : i === paso ? "actual" : "luego";
        return <li key={p.titulo} data-estado={estado} aria-current={estado === "actual" ? "step" : undefined}>
          <i aria-hidden="true">{i < paso ? <IconoPanel tipo="check" size={18}/> : i + 1}</i>
          <div><h3>{p.titulo}</h3><p>{p.detalle}</p>
            <p className={s.como}>Como <b>{p.quien}</b> · {rol.app}</p>
            {estado === "actual" && <div className={s.acciones}>
              <button className={s.primario} disabled={!!ocupado} onClick={() => void abrir(rol, p.destino)}>{ocupado === rol.id ? "Entrando…" : `Abrir ${rol.app}`}</button>
              <button className={s.secundario} onClick={() => marcar(i + 1)}>{i === PASOS.length - 1 ? "Terminar" : "Hecho, siguiente paso"}</button></div>}
          </div></li>;
      })}</ol>
      {paso >= PASOS.length && <p role="status" className={s.fin}>Recorrido completo: el pedido pasó por cliente, restaurante, cocina, repartidora, despacho y liquidación.</p>}
    </section>
    <section aria-labelledby="titulo-soporte-demo" className={s.recorrido}>
      <div className={s.tituloFila}><h2 id="titulo-soporte-demo">Recorridos guiados de soporte e incidencias</h2></div>
      <ol>
        <li data-estado="actual">
          <i aria-hidden="true">A</i>
          <div>
            <h3>Falta un producto (saldo Qatu inmediato)</h3>
            <p>En el seguimiento de un pedido entregado o con incidencia, abre «¿Problema con tu pedido?», elige «Falta un producto», marca el plato faltante y selecciona «Saldo Qatu inmediato». Si es ≤ S/ 60 y no superas 3 en 30 días, se abona al instante y puedes usarlo en tu próximo carrito o verlo en Mi cuenta.</p>
            <div className={s.acciones}>
              <a className={s.primario} href="/cuenta">Ver saldo en Mi cuenta</a>
              <a className={s.secundario} href="/vitrina/polleria">Probar en carrito</a>
            </div>
          </div>
        </li>
        <li data-estado="actual">
          <i aria-hidden="true">B</i>
          <div>
            <h3>No llegó (devolución manual por Yape)</h3>
            <p>Reporta «No llegó» con devolución por Yape en el seguimiento del pedido. El caso entra a la bandeja de Soporte en Administración para aprobar la devolución, registrar el número de operación Yape y asignar el responsable (comercio, operador o plataforma).</p>
            <div className={s.acciones}>
              <button className={s.primario} disabled={!!ocupado} onClick={() => void abrir(ROLES.find(r => r.id === "admin")!)}>Abrir Soporte en Administración</button>
            </div>
          </div>
        </li>
        <li data-estado="actual">
          <i aria-hidden="true">C</i>
          <div>
            <h3>Pedido programado y saturación del local (033)</h3>
            <p>En la vitrina elige «Programar» para hoy o los 2 días siguientes en franjas de 15 min (máx. 4 por franja), o activa «Estoy ocupado» (+10/+20/+30 min) y «Pausa con duración» desde Qatu Food Socios → «Tiempos».</p>
            <div className={s.acciones}>
              <a className={s.primario} href="/vitrina/polleria">Programar pedido</a>
              <button className={s.secundario} disabled={!!ocupado} onClick={() => void abrir(ROLES.find(r => r.id === "encargado")!)}>Abrir Tiempos en Socios</button>
            </div>
          </div>
        </li>
      </ol>
    </section>
    {grupos.map(g => <section key={g} aria-labelledby={"modo-" + g} className={s.grupo}>
      <h2 id={"modo-" + g}>{g}</h2>
      <ul className={s.roles}>{ROLES.filter(r => r.modo === g).map(r => <li key={r.id} data-tono={r.tono}>
        <span className={s.icono}><IconoPanel tipo={r.icono}/></span>
        <div><span className={s.app}>{r.app}</span><h3>{r.nombre}</h3><p>{r.detalle}</p>
          {r.entrada && <p className={s.cuenta}>Usuario <code>{r.entrada.login}</code></p>}</div>
        <button className={s.entrar} disabled={!!ocupado} onClick={() => void abrir(r)} aria-label={`Entrar como ${r.nombre.toLowerCase()} (${r.app})`}>
          {ocupado === r.id ? "Entrando…" : r.entrada ? "Entrar" : "Abrir"}</button>
      </li>)}</ul>
    </section>)}
    <section aria-labelledby="demo-mkt-034" className={s.grupo}>
      <h2 id="demo-mkt-034">Recorrido 034 · Marketing administrable</h2>
      <p className={s.nota}>
        1) Entra como Equipo Qatu Food en <code>/admin</code> → «Marketing» para crear banners, colecciones, promos cofinanciadas y fijar el presupuesto mensual (alerta 80 % / corte 100 %).
        2) Entra como Dueño en <code>/gestion</code> → «Marketing» para crear promos 2x1 o % y activar tarjeta de sellos.
        3) Revisa el carrusel accesible en <code>/</code>, el descuento en el carrito y «Invita y gana» + «Novedades» en <code>/cuenta</code>.
      </p>
    </section>
    <p className={s.nota}>La app móvil del comprador (Flutter) usa esta misma API: ábrela desde VS Code con «Qatu Food · app móvil (web)».</p>
  </main>;
}
