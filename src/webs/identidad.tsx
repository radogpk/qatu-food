import { MARCA } from '../marca';
﻿import type { MouseEvent, ReactNode } from "react";
import { urlComun } from "../compra/carrito";
import "./publico.css";

const trazos = {
  pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  flecha: <><path d="M4 12h15m-6-6 6 6-6 6"/></>,
  volver: <><path d="M20 12H5m6-6-6 6 6 6"/></>,
  bolsa: <><path d="M4 7.5h16l1 13H3l1-13Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/></>,
  tienda: <><path d="M3 10l2-6h14l2 6M4 11v9h16v-9M8 20v-6h4v6"/><path d="M3 10a3 3 0 0 0 5 2 3 3 0 0 0 4 0 3 3 0 0 0 4 0 3 3 0 0 0 5-2"/></>,
  busca: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  suma: <path d="M5 12h14M12 5v14"/>,
  resta: <path d="M5 12h14"/>,
  si: <path d="m4 12 5 5L20 6"/>,
  no: <><circle cx="12" cy="12" r="8.5"/><path d="m6 18 12-12"/></>,
  reloj: <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
  pago: <><rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M3 10h18m-14 5h3"/></>,
  persona: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  plato: <><path d="M5 15a7 7 0 0 1 14 0M12 8V6m-2 0h4"/><path d="M2.5 15h19M4 19h16"/></>,
  pollo: <><path d="M15.5 3.5a5 5 0 0 1 0 7.5l-5 5a3.5 3.5 0 1 1-5-5l5-5a5 5 0 0 1 5-2.5Z"/><path d="m7 17-3.5 3.5"/><circle cx="3" cy="21" r="1"/></>,
  pizza: <><path d="M12 21 3 6a15 15 0 0 1 18 0L12 21Z"/><path d="M5 9a13 13 0 0 1 14 0"/><circle cx="10" cy="12" r="1"/><circle cx="14" cy="14" r="1"/></>,
  olla: <><path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5Z"/><path d="M2 10h20M9 6.5c0-1 1-1 1-2.5m4 2.5c0-1 1-1 1-2.5"/></>,
  // 026 · Verticales, cocinas y datos de servicio.
  restaurante: <><path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5m4-5v5M17 21V3c-2 1-3 4-3 7 0 2 1 3 3 3"/></>,
  mercado: <><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h3l2.2 11.2a1.6 1.6 0 0 0 1.6 1.3h8.3a1.6 1.6 0 0 0 1.6-1.2L21 7H6.3"/></>,
  bodega: <><path d="M3 10l2-6h14l2 6M4 11v9h16v-9M8 20v-6h4v6"/><path d="M3 10a3 3 0 0 0 5 2 3 3 0 0 0 4 0 3 3 0 0 0 4 0 3 3 0 0 0 5-2"/></>,
  licoreria: <><path d="M10 2h4v4l1.5 3a4 4 0 0 1 .5 2v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9a4 4 0 0 1 .5-2L10 6V2Z"/><path d="M8 13h8"/></>,
  farmacia: <><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></>,
  pasteleria: <><path d="M4 21h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7Z"/><path d="M4 16c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 12V8m0-3.5c.8.6 1 1.6 0 2.5-1-.9-.8-1.9 0-2.5Z"/></>,
  mascotas: <><circle cx="5.5" cy="10" r="2"/><circle cx="9.5" cy="5.5" r="2"/><circle cx="14.5" cy="5.5" r="2"/><circle cx="18.5" cy="10" r="2"/><path d="M8 17.5c0-2.5 2-5 4-5s4 2.5 4 5c0 2-2 2.5-4 2s-4 0-4-2Z"/></>,
  envios: <><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/></>,
  hamburguesa: <><path d="M4 11a8 6 0 0 1 16 0H4Z"/><path d="M3 14.5h18M4.5 18h15a0 0 0 0 1 0 0 2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2Z"/></>,
  chifa: <><path d="M3 11h18a9 9 0 0 1-18 0Z"/><path d="m14 3-4 8m8-6-6 6"/></>,
  pescado: <><path d="M2 12c3-4 7-6 11-6 4 0 7 3 8 6-1 3-4 6-8 6-4 0-8-2-11-6Z"/><path d="M2 12 0 9m2 3-2 3"/><circle cx="16" cy="11" r="1"/></>,
  parrilla: <><path d="M4 9h16a8 8 0 0 1-16 0Z"/><path d="M8 17l-2 4m10-4 2 4M8 6c0-1 1-1 1-2.5M12 6c0-1 1-1 1-2.5M16 6c0-1 1-1 1-2.5"/></>,
  postre: <><path d="M5 11h14l-2 10H7L5 11Z"/><path d="M6 11a6 6 0 0 1 12 0"/><circle cx="12" cy="4" r="1.3"/></>,
  saludable: <><path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15Z"/><path d="M5 19c3-4 6-7 10-10"/></>,
  cafe: <><path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2.5c0 1-1 1-1 2.5m4-2.5c0 1-1 1-1 2.5"/></>,
  estrella: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3Z"/>,
  moto: <><circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M8.5 17h6l3-6h-4l-2-3H8m6 3-3 6M16 8h2.5"/></>,
  etiqueta: <><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Z"/><circle cx="7.5" cy="7.5" r="1.5"/></>,
  ordenar: <path d="M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3"/>,
  cerrar: <path d="M6 6l12 12M18 6 6 18"/>,
  historial: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></>,
  tendencia: <path d="m3 17 6-6 4 4 8-8m0 0h-5m5 0v5"/>,
};
/** 026 · Icono de cada vertical y de cada tipo de cocina, por el nombre estable que entrega el servidor. */
export const ICONO_VERTICAL: Record<string, TipoIcono> = {
  restaurante: "restaurante", mercado: "mercado", bodega: "bodega", licoreria: "licoreria", farmacia: "farmacia",
  pasteleria: "pasteleria", mascotas: "mascotas", envios: "envios",
  pollo: "pollo", pizza: "pizza", hamburguesa: "hamburguesa", chifa: "chifa", olla: "olla", pescado: "pescado",
  parrilla: "parrilla", postre: "postre", saludable: "saludable", cafe: "cafe",
};
export type TipoIcono = keyof typeof trazos;

/** Icono de una categoría de comercio, por palabras clave; si no hay coincidencia, un plato. */
export function iconoCategoria(categoria: string): TipoIcono {
  const t = categoria.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/pollo|polleria|brasa/.test(t)) return "pollo";
  if (/pizz/.test(t)) return "pizza";
  if (/caldo|sopa|puca|patasca/.test(t)) return "olla";
  return "plato";
}

export function Icono({ tipo, size = 20 }: { tipo: TipoIcono; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{trazos[tipo]}</svg>;
}

export function Flor({ className = "" }: { className?: string }) {
  return <svg className={className} viewBox="0 0 100 100" fill="none" aria-hidden="true">
    {[0, 45, 90, 135, 180, 225, 270, 315].map(angulo => <path key={angulo} transform={`rotate(${angulo} 50 50)`} d="M50 45C41 34 36 23 43 12c2 5 5 7 7 8 3-2 5-5 7-8 7 12 2 22-7 33Z" fill="currentColor"/>)}
    <circle cx="50" cy="50" r="8" fill="#f28c1b"/>
  </svg>;
}

export function Cabecera({ escaparate = false, ingresoActivo = true }: { escaparate?: boolean; ingresoActivo?: boolean }) {
  function irALaVitrina(e: MouseEvent<HTMLAnchorElement>) {
    const comun = urlComun(e.currentTarget.getAttribute("href") || "/");
    if (comun.host !== window.location.host && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault(); window.location.assign(comun.toString());
    }
  }
  return <header className={escaparate ? "ayp-cabecera banda" : "ayp-cabecera"}><div className="ayp-limite ayp-cabecera-fila">
    <a className="ayp-marca" href="/" onClick={irALaVitrina} aria-label={`${MARCA.nombre}, inicio`}><Flor/><span>{MARCA.logotipo[0]} <b>{MARCA.logotipo[1]}</b></span></a>
    <nav aria-label="Navegación principal"><a href={escaparate ? "#restaurantes" : "/#restaurantes"} onClick={irALaVitrina}>Restaurantes</a>{ingresoActivo && <a href="/cuenta" onClick={irALaVitrina}><Icono tipo="persona" size={17}/> Mi cuenta</a>}<a href="/gestion"><Icono tipo="tienda" size={17}/> Gestión</a></nav>
  </div></header>;
}

export function Pie({ comercio }: { comercio?: string }) {
  const libro = "/libro-de-reclamaciones" + (comercio ? "?comercio=" + encodeURIComponent(comercio) : "");
  return <footer className="ayp-pie"><div className="ayp-limite">
    <span>{MARCA.nombre}</span>
    <nav aria-label="Información legal" className="ayp-legal">
      <a className="ayp-libro" href={libro}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z"/><path d="M4 19a2 2 0 0 1 2-2h13M9 7h6M9 11h6"/></svg>Libro de Reclamaciones</a>
      <a href="/terminos">Términos y condiciones</a>
      <a href="/privacidad">Privacidad</a>
      <a href="/tratamiento-de-datos">Datos personales</a>
    </nav>
    <span><Icono tipo="pin" size={16}/> Ayacucho, Perú</span>
  </div></footer>;
}

export function Marco({ children, escaparate = false, comercio, ingresoActivo = true }: { children: ReactNode; escaparate?: boolean; comercio?: string; ingresoActivo?: boolean }) {
  return <div className="ayp-publico"><a className="ayp-saltar" href="#principal">Saltar al contenido</a><Cabecera escaparate={escaparate} ingresoActivo={ingresoActivo}/>{children}<Pie comercio={comercio}/></div>;
}

export function soles(centimos: number) {
  return `S/ ${(centimos / 100).toFixed(2)}`;
}
