"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "./panel.module.css";

type DatosTiempos = {
  estado: {
    prepMinutes: number;
    prepEfectivoMin: number;
    capacityActive: number;
    slotCapacity: number;
    busyExtraMinutes: number;
    busyUntil: string | null;
    autoBusyExtraMinutes: number;
    paused: boolean;
    pausedUntil: string | null;
    pauseKind: string | null;
    pauseReason: string;
    activosSinRecoger: number;
    altaDemanda: boolean;
    historial: Array<{ id: string; tipo: string; minutosExtra: number; motivo: string; actor: string; creadoEn: string }>;
  };
  fechasEspeciales: Array<{ id: string; fecha: string; cerrado: boolean; apertura: string | null; cierre: string | null; etiqueta: string }>;
  metricas: { prepDeclaradoMin: number; prepRealMin: number; totalPedidos: number; aceptados: number; porcentajeAceptacion: number; vencidos: number; minutosEnPausa: number };
  programados: Array<{ referencia: string; programadoPara: string; liberaEn: string; comprador: string; totalCentimos: number }>;
};

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);
const horaCorta = (iso: string) => new Intl.DateTimeFormat("es-PE", { dateStyle: "short", timeStyle: "short", timeZone: "America/Lima" }).format(new Date(iso));

/** 033 · Modo ocupado, pausa con duración, capacidad, fechas especiales, programados y métricas de 7 días. */
export function TiemposGestion({
  api,
  esDueno,
  alError,
  alAviso,
}: {
  api: <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;
  esDueno: boolean;
  alError: (e: unknown) => void;
  alAviso: (msg: string) => void;
}) {
  const [datos, setDatos] = useState<DatosTiempos | null>(null);
  const [duracionOcupado, setDuracionOcupado] = useState<number>(30);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setDatos(await api<DatosTiempos>("tiempos"));
    } catch (e) {
      alError(e);
    }
  }, [api, alError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function cambiarOcupado(extraMin: 0 | 10 | 20 | 30) {
    setOcupado(true);
    try {
      await api("tiempos/ocupado", "POST", { extraMin, duracionMin: extraMin > 0 ? duracionOcupado : null });
      alAviso(extraMin > 0 ? `Modo ocupado activado (+${extraMin} min).` : "Modo ocupado desactivado.");
      await cargar();
    } catch (e) {
      alError(e);
    }
    setOcupado(false);
  }

  async function cambiarPausa(pausar: boolean, duracionMin?: number | "dia", motivo?: string) {
    setOcupado(true);
    try {
      await api("tiempos/pausa", "POST", { pausar, duracionMin, motivo });
      alAviso(pausar ? "Sede pausada." : "Sede reanudada.");
      await cargar();
    } catch (e) {
      alError(e);
    }
    setOcupado(false);
  }

  async function guardarCapacidad(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setOcupado(true);
    try {
      await api("tiempos/capacidad", "PATCH", {
        capacityActive: Number(f.get("capacityActive")),
        slotCapacity: Number(f.get("slotCapacity")),
      });
      alAviso("Capacidad actualizada.");
      await cargar();
    } catch (err) {
      alError(err);
    }
    setOcupado(false);
  }

  async function guardarFecha(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setOcupado(true);
    try {
      await api("tiempos/fechas", "POST", {
        fecha: f.get("fecha"),
        cerrado: f.get("cerrado") === "on",
        apertura: f.get("apertura") || "09:00",
        cierre: f.get("cierre") || "22:00",
        etiqueta: f.get("etiqueta") || "",
      });
      form.reset();
      alAviso("Fecha especial guardada.");
      await cargar();
    } catch (err) {
      alError(err);
    }
    setOcupado(false);
  }

  if (!datos) return <p role="status">Cargando tiempos y programados…</p>;
  const { estado, metricas, programados, fechasEspeciales } = datos;

  return (
    <section aria-label="Tiempos y pedidos programados" data-testid="gestion-tiempos">
      <div className={s.titulo}>
        <h2>Tiempos y programados</h2>
        <button className={s.secundario} onClick={() => void cargar()}>Actualizar</button>
      </div>

      <dl className={s.kpis} aria-label="Resumen operativo y últimos 7 días">
        <div><dt>Prep. efectivo</dt><dd>{estado.prepEfectivoMin} min</dd></div>
        <div><dt>Carga cocina</dt><dd>{estado.activosSinRecoger} / {estado.capacityActive}</dd></div>
        <div><dt>Prep. real (7 d)</dt><dd>{metricas.prepRealMin || metricas.prepDeclaradoMin} min</dd></div>
        <div><dt>Aceptación (7 d)</dt><dd>{metricas.porcentajeAceptacion}%</dd></div>
        <div><dt>Vencidos (7 d)</dt><dd>{metricas.vencidos}</dd></div>
        <div><dt>Pausa (7 d)</dt><dd>{metricas.minutosEnPausa} min</dd></div>
      </dl>

      <div className={s.ajustes}>
        <fieldset className={s.camposCarta}>
          <legend>Botón «Estoy ocupado»</legend>
          <p className={s.aux}>
            {estado.busyExtraMinutes > 0
              ? `Activo: +${estado.busyExtraMinutes} min${estado.busyUntil ? ` hasta ${horaCorta(estado.busyUntil)}` : ""}.`
              : "Desactivado."}{" "}
            {estado.autoBusyExtraMinutes > 0 && `(Saturación automática +${estado.autoBusyExtraMinutes} min)`}
          </p>
          <label>
            Duración al activar
            <select value={duracionOcupado} onChange={e => setDuracionOcupado(Number(e.target.value))}>
              <option value={30}>30 minutos</option>
              <option value={60}>60 minutos</option>
              <option value={90}>90 minutos</option>
              <option value={0}>Hasta apagarlo</option>
            </select>
          </label>
          <div className={s.botones}>
            <button type="button" className={s.primario} disabled={ocupado} data-testid="ocupado-10" onClick={() => void cambiarOcupado(10)}>+10 min</button>
            <button type="button" className={s.primario} disabled={ocupado} data-testid="ocupado-20" onClick={() => void cambiarOcupado(20)}>+20 min</button>
            <button type="button" className={s.primario} disabled={ocupado} data-testid="ocupado-30" onClick={() => void cambiarOcupado(30)}>+30 min</button>
            {estado.busyExtraMinutes > 0 && (
              <button type="button" className={s.secundario} disabled={ocupado} data-testid="ocupado-apagar" onClick={() => void cambiarOcupado(0)}>Apagar ocupado</button>
            )}
          </div>
        </fieldset>

        <fieldset className={s.camposCarta}>
          <legend>Pausa temporal con reapertura automática</legend>
          {estado.paused ? (
            <>
              <p className={s.aux}>
                Sede pausada ({estado.pauseKind ?? "manual"}): {estado.pauseReason}
                {estado.pausedUntil ? ` · Reabre ${horaCorta(estado.pausedUntil)}` : ""}
              </p>
              <button type="button" className={s.primario} disabled={ocupado} data-testid="reanudar-sede-tiempos" onClick={() => void cambiarPausa(false)}>
                Reanudar ahora
              </button>
            </>
          ) : (
            <div className={s.botones}>
              <button type="button" className={s.secundario} disabled={ocupado} onClick={() => void cambiarPausa(true, 15, "Pausa rápida 15 min")}>Pausar 15 min</button>
              <button type="button" className={s.secundario} disabled={ocupado} onClick={() => void cambiarPausa(true, 30, "Pausa 30 min")}>Pausar 30 min</button>
              <button type="button" className={s.secundario} disabled={ocupado} onClick={() => void cambiarPausa(true, 60, "Pausa 60 min")}>Pausar 60 min</button>
              <button type="button" className={s.secundario} disabled={ocupado} onClick={() => void cambiarPausa(true, "dia", "Cerrado resto del día")}>Resto del día</button>
            </div>
          )}
        </fieldset>

        {esDueno && (
          <form onSubmit={guardarCapacidad} className={s.camposCarta}>
            <legend>Capacidad de cocina y franjas</legend>
            <label>Pedidos activos antes de saturación (100%)
              <input name="capacityActive" type="number" min={1} max={100} defaultValue={estado.capacityActive} required />
            </label>
            <label>Máximo programados por franja de 15 min
              <input name="slotCapacity" type="number" min={1} max={50} defaultValue={estado.slotCapacity} required />
            </label>
            <button className={s.primario} disabled={ocupado}>Guardar capacidad</button>
          </form>
        )}
      </div>

      <section style={{ marginTop: "1.25rem" }} data-testid="lista-programados-gestion">
        <h3>Pedidos programados ({programados.length})</h3>
        {programados.length === 0 ? <p className={s.vacio}>No hay pedidos programados pendientes de liberación.</p> : (
          <div className={s.rejilla}>
            {programados.map(p => (
              <article key={p.referencia} className={s.pedido}>
                <header className={s.fila}>
                  <div><h3>{p.referencia}</h3><span className={s.aux}>{p.comprador} · {soles(p.totalCentimos)}</span></div>
                  <span className={s.estado}>programado</span>
                </header>
                <p className={s.aux}>Para: {horaCorta(p.programadoPara)} · Pasa a cocina: {horaCorta(p.liberaEn)}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      <section style={{ marginTop: "1.25rem" }}>
        <h3>Fechas especiales (feriados y horarios distintos)</h3>
        <form onSubmit={guardarFecha} className={s.ajustes}>
          <label>Fecha<input name="fecha" type="date" required /></label>
          <label className={s.check}><input name="cerrado" type="checkbox" /> Cerrado todo el día</label>
          <label>Apertura<input name="apertura" type="time" defaultValue="10:00" /></label>
          <label>Cierre<input name="cierre" type="time" defaultValue="18:00" /></label>
          <label>Etiqueta<input name="etiqueta" maxLength={80} placeholder="Ej. Semana Santa" /></label>
          <button className={s.primario} disabled={ocupado}>Guardar fecha</button>
        </form>
        {fechasEspeciales.length > 0 && (
          <ul className={s.lineas} style={{ marginTop: "0.75rem" }}>
            {fechasEspeciales.map(f => (
              <li key={f.id}>
                <b>{f.fecha}</b> · {f.cerrado ? "Cerrado" : `${f.apertura}–${f.cierre}`} {f.etiqueta && `(${f.etiqueta})`}{" "}
                <button type="button" className={s.secundario} disabled={ocupado} onClick={() => void api(`tiempos/fechas/${encodeURIComponent(f.id)}`, "DELETE").then(() => cargar()).catch(alError)}>
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
