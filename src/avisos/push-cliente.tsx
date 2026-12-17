"use client";

import { useCallback, useEffect, useState } from "react";
import s from "../app/gestion/panel.module.css";

// 030 · Activa los avisos push de este navegador (Web Push estándar). Pide permiso solo cuando la persona toca el botón,
// registra el trabajador de avisos y envía la suscripción a la API de su rol. El aviso de oferta llega aunque la app esté
// cerrada, cuando el servidor tenga autorizado el servicio de avisos del navegador (ver acta 030).

type Estado = "cargando" | "no-disponible" | "sin-servicio" | "bloqueado" | "inactivo" | "activo" | "error";
type Api = { estado: string; alta: string; baja: string };

const base64url = (texto: string) => {
  const relleno = "=".repeat((4 - (texto.length % 4)) % 4);
  const bin = atob((texto + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};

async function pedir<T>(url: string, metodo = "GET", datos?: unknown): Promise<T> {
  const r = await fetch(url, { method: metodo, cache: "no-store", credentials: "same-origin",
    headers: datos ? { "Content-Type": "application/json" } : undefined, body: datos ? JSON.stringify(datos) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error ?? "No se pudo actualizar los avisos.");
  return j as T;
}

export function AvisosPush({ api, alcance, titulo, explicacion }: { api: Api; alcance: string; titulo: string; explicacion: string }) {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [mensaje, setMensaje] = useState("");
  const [clave, setClave] = useState<string | null>(null);

  const revisar = useCallback(async () => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || !window.isSecureContext) {
      setEstado("no-disponible"); return;
    }
    if (Notification.permission === "denied") { setEstado("bloqueado"); return; }
    try {
      const r = await pedir<{ clavePublica: string; suscribible: boolean; suscripciones?: unknown[] }>(api.estado);
      setClave(r.clavePublica);
      // Sin un servicio de avisos autorizado no se intenta suscribir: eso contactaría a un tercero.
      if (!r.suscribible) { setEstado("sin-servicio"); return; }
      const registro = await navigator.serviceWorker.getRegistration(alcance);
      const propia = registro ? await registro.pushManager.getSubscription() : null;
      setEstado(propia && (r.suscripciones?.length ?? 1) > 0 ? "activo" : "inactivo");
    } catch { setEstado("inactivo"); }
  }, [api.estado, alcance]);
  useEffect(() => { void revisar(); }, [revisar]);

  async function activar() {
    setMensaje("");
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") { setEstado(permiso === "denied" ? "bloqueado" : "inactivo"); return; }
      const registro = await navigator.serviceWorker.register("/avisos-sw.js", { scope: alcance });
      await navigator.serviceWorker.ready;
      const llave = clave ?? (await pedir<{ clavePublica: string }>(api.estado)).clavePublica;
      const sub = (await registro.pushManager.getSubscription()) ??
        await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64url(llave) });
      const j = sub.toJSON();
      await pedir(api.alta, "POST", { canal: "webpush", endpoint: j.endpoint, claves: j.keys, plataforma: /Android/i.test(navigator.userAgent) ? "android" : /iPhone|iPad/i.test(navigator.userAgent) ? "ios" : "web" });
      setEstado("activo"); setMensaje("Avisos activados en este dispositivo.");
    } catch (e) {
      setEstado("error");
      setMensaje(e instanceof Error && e.message ? "No se pudieron activar los avisos: " + e.message : "No se pudieron activar los avisos en este navegador.");
    }
  }
  async function desactivar() {
    setMensaje("");
    try {
      const registro = await navigator.serviceWorker.getRegistration(alcance);
      const sub = registro ? await registro.pushManager.getSubscription() : null;
      if (sub) { await pedir(api.baja, "POST", { endpoint: sub.endpoint }); await sub.unsubscribe().catch(() => false); }
      setEstado("inactivo"); setMensaje("Avisos desactivados en este dispositivo.");
    } catch (e) { setMensaje(e instanceof Error ? e.message : "No se pudo desactivar."); }
  }

  return <section className={s.bloque} aria-label={titulo}>
    <div className={s.fila}><div><h3>{titulo}</h3><p className={s.aux}>{explicacion}</p></div>
      {estado === "activo" ? <button type="button" className={s.secundario} onClick={() => void desactivar()}>Desactivar avisos</button>
        : estado === "inactivo" || estado === "error" ? <button type="button" className={s.primario} onClick={() => void activar()}>Activar avisos</button> : null}</div>
    <p role="status" className={s.aux}>{
      estado === "cargando" ? "Revisando los avisos…" :
      estado === "no-disponible" ? "Este navegador no admite avisos push. Mantén la app abierta: te avisa con sonido y vibración." :
      estado === "sin-servicio" ? "Los avisos con la app cerrada se activan cuando la plataforma se publique. Mientras tanto, con la app abierta te avisa con sonido y vibración." :
      estado === "bloqueado" ? "Los avisos están bloqueados para este sitio. Permítelos en la configuración del navegador." :
      estado === "activo" ? "Avisos activos en este dispositivo." :
      mensaje || "Avisos apagados en este dispositivo."}</p>
  </section>;
}

/**
 * Suscribe este navegador a los avisos push y envía la suscripción a `alta`. Silencioso: si el navegador no admite push
 * o el servicio de avisos no responde, la página sigue avisando mientras esté abierta. Devuelve si quedó suscrito.
 */
export async function suscribirEsteNavegador(alcance: string, alta: string): Promise<boolean> {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || Notification.permission !== "granted") return false;
    const registro = await navigator.serviceWorker.register("/avisos-sw.js", { scope: alcance });
    await navigator.serviceWorker.ready;
    const { clavePublica, suscribible } = await pedir<{ clavePublica: string; suscribible: boolean }>("/api/v1/avisos/clave");
    if (!suscribible) return false;
    const sub = (await registro.pushManager.getSubscription()) ??
      await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64url(clavePublica) });
    const j = sub.toJSON();
    await pedir(alta, "POST", { canal: "webpush", endpoint: j.endpoint, claves: j.keys, plataforma: /Android/i.test(navigator.userAgent) ? "android" : /iPhone|iPad/i.test(navigator.userAgent) ? "ios" : "web" });
    return true;
  } catch { return false; }
}
