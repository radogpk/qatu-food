"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { detectarNuevas, tituloConContador } from "./novedades";

const PREFERENCIA_SONIDO = "ayp-avisos-sonido";
type Permiso = NotificationPermission | "no-disponible";

let audio: AudioContext | null = null;
function contextoAudio(): AudioContext | null {
  try {
    const Clase = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Clase) return null;
    audio ??= new Clase();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    return audio;
  } catch { return null; }
}

/** Dos tonos cortos generados en el equipo, sin archivos ni servicios externos. */
export function sonarAviso() {
  const ctx = contextoAudio();
  if (!ctx) return;
  const inicio = ctx.currentTime + 0.02;
  [880, 1175].forEach((frecuencia, i) => {
    const osc = ctx.createOscillator();
    const volumen = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = frecuencia;
    const t = inicio + i * 0.22;
    volumen.gain.setValueAtTime(0.0001, t);
    volumen.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    volumen.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(volumen).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  });
}

function permisoActual(): Permiso {
  return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "no-disponible";
}

async function registrarTrabajador(alcance: string) {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  await navigator.serviceWorker.register("/avisos-sw.js", { scope: alcance }).catch(() => {});
}

/**
 * Muestra una notificación del sistema si la persona la permitió.
 * Android exige mostrarla desde un trabajador de servicio; en escritorio basta el constructor.
 */
export async function notificar(titulo: string, cuerpo: string, etiqueta: string, alcance: string) {
  if (permisoActual() !== "granted") return false;
  const opciones: NotificationOptions = { body: cuerpo, tag: etiqueta, lang: "es-PE", icon: "/marca/qatu-192.png" };
  try {
    const n = new Notification(titulo, opciones);
    n.onclick = () => { window.focus(); n.close(); };
    return true;
  } catch {
    const registro = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration(alcance).catch(() => undefined) : undefined;
    if (!registro) return false;
    await registro.showNotification(titulo, { ...opciones, data: { url: location.href } }).catch(() => {});
    return true;
  }
}

/** Permiso de notificaciones del navegador para un alcance (/gestion, /aliado o /seguimiento). */
export function usePermisoNotificaciones(alcance: string) {
  const [permiso, setPermiso] = useState<Permiso>("default");
  useEffect(() => {
    const actual = permisoActual();
    setPermiso(actual);
    if (actual === "granted") void registrarTrabajador(alcance);
  }, [alcance]);
  const pedirPermiso = useCallback(async () => {
    contextoAudio();
    if (permisoActual() === "no-disponible") { setPermiso("no-disponible"); return; }
    const resultado = await Notification.requestPermission();
    setPermiso(resultado);
    if (resultado === "granted") await registrarTrabajador(alcance);
  }, [alcance]);
  return { permiso, pedirPermiso };
}

type Opciones<T> = {
  activo: boolean;
  consultar: () => Promise<T[]>;
  clave: (elemento: T) => string;
  alcance: string;
  describir: (nuevos: T[]) => { titulo: string; cuerpo: string };
  intervaloMs?: number;
  alNuevos?: (nuevos: T[]) => void;
  alError?: (error: unknown) => void;
};

/**
 * Sondeo ligero de pendientes. Avisa con sonido, notificación y contador en el título
 * cuando aparece una clave que no estaba en la consulta anterior.
 */
export function useAvisos<T>({ activo, consultar, clave, alcance, describir, intervaloMs = 8000, alNuevos, alError }: Opciones<T>) {
  const [pendientes, setPendientes] = useState<T[]>([]);
  const [nuevos, setNuevos] = useState<T[]>([]);
  const [sonido, setSonidoEstado] = useState(true);
  const { permiso, pedirPermiso } = usePermisoNotificaciones(alcance);
  const conocidas = useRef<Set<string> | null>(null);
  const turno = useRef(0);
  const refs = useRef({ consultar, clave, describir, alNuevos, alError, sonido, alcance });
  refs.current = { consultar, clave, describir, alNuevos, alError, sonido, alcance };

  useEffect(() => { setSonidoEstado(localStorage.getItem(PREFERENCIA_SONIDO) !== "no"); }, []);
  const setSonido = useCallback((valor: boolean) => {
    setSonidoEstado(valor);
    localStorage.setItem(PREFERENCIA_SONIDO, valor ? "si" : "no");
    if (valor) contextoAudio();
  }, []);

  // El navegador solo permite sonido después de una interacción: se prepara al primer toque o tecla.
  useEffect(() => {
    const preparar = () => { contextoAudio(); };
    window.addEventListener("pointerdown", preparar, { once: true });
    window.addEventListener("keydown", preparar, { once: true });
    return () => { window.removeEventListener("pointerdown", preparar); window.removeEventListener("keydown", preparar); };
  }, []);

  const revisar = useCallback(async () => {
    const orden = ++turno.current;
    const r = refs.current;
    try {
      const lista = await r.consultar();
      if (orden !== turno.current) return;
      const { nuevas, conocidas: siguiente } = detectarNuevas(conocidas.current, lista.map(r.clave));
      conocidas.current = siguiente;
      setPendientes(lista);
      if (!nuevas.length) return;
      const recientes = lista.filter(e => nuevas.includes(r.clave(e)));
      setNuevos(recientes);
      if (r.sonido) sonarAviso();
      const { titulo, cuerpo } = r.describir(recientes);
      void notificar(titulo, cuerpo, "ayp-" + nuevas.join(","), r.alcance);
      r.alNuevos?.(recientes);
    } catch (e) {
      if (orden === turno.current) r.alError?.(e);
    }
  }, []);

  useEffect(() => {
    if (!activo) {
      ++turno.current;
      conocidas.current = null;
      setPendientes([]); setNuevos([]);
      return;
    }
    void revisar();
    // Se consulta también en segundo plano: es cuando más se necesita el aviso.
    const id = window.setInterval(() => void revisar(), intervaloMs);
    const alVolver = () => { if (!document.hidden) void revisar(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", alVolver); ++turno.current; };
  }, [activo, intervaloMs, revisar]);

  // Contador en el título de la pestaña.
  const cantidad = activo ? pendientes.length : 0;
  useEffect(() => {
    document.title = tituloConContador(document.title, cantidad);
  }, [cantidad]);
  useEffect(() => () => { document.title = tituloConContador(document.title, 0); }, []);

  const descartar = useCallback(() => setNuevos([]), []);
  return { pendientes, nuevos, descartar, revisar, sonido, setSonido, permiso, pedirPermiso };
}

const textoPermiso: Record<Permiso, string> = {
  granted: "Notificaciones activadas",
  denied: "Notificaciones bloqueadas en este navegador",
  default: "Activar notificaciones",
  "no-disponible": "Este navegador no admite notificaciones",
};

/** Controles compartidos: activar notificaciones del navegador y silenciar el sonido. */
export function ControlesAvisos({ permiso, pedirPermiso, sonido, setSonido, clase, claseBoton, etiqueta = "Avisos de pedidos", textoActivar }: {
  permiso: Permiso; pedirPermiso: () => Promise<void>; sonido?: boolean; setSonido?: (v: boolean) => void;
  clase?: string; claseBoton?: string; etiqueta?: string; textoActivar?: string;
}) {
  return <div className={clase} role="group" aria-label={etiqueta}>
    <button type="button" className={claseBoton} disabled={permiso !== "default"} onClick={() => void pedirPermiso()}>{permiso === "default" && textoActivar ? textoActivar : textoPermiso[permiso]}</button>
    {setSonido && <button type="button" className={claseBoton} aria-pressed={sonido} onClick={() => setSonido(!sonido)}>{sonido ? "Sonido activado" : "Sonido silenciado"}</button>}
  </div>;
}
