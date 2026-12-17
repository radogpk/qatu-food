"use client";

import { useCallback, useEffect, useState } from "react";
import s from "../gestion/panel.module.css";

type SedeTiemposAdmin = {
  id: string;
  name: string;
  comercio: string;
  prepEfectivoMin: number;
  capacityActive: number;
  activosSinRecoger: number;
  altaDemanda: boolean;
  busyExtraMinutes: number;
  autoBusyExtraMinutes: number;
  paused: boolean;
  pauseKind: string | null;
  pauseReason: string;
  metricas: { prepDeclaradoMin: number; prepRealMin: number; porcentajeAceptacion: number; vencidos: number; minutosEnPausa: number };
};

/** 033 · Monitoreo Admin de tiempos, saturación, pausas por vencimiento y control remoto de sedes. */
export function TiemposAdmin({
  api,
  alError,
  alAviso,
}: {
  api: <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;
  alError: (e: unknown) => void;
  alAviso: (msg: string) => void;
}) {
  const [sedes, setSedes] = useState<SedeTiemposAdmin[] | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const d = await api<{ sedes: SedeTiemposAdmin[] }>("tiempos");
      setSedes(d.sedes);
    } catch (e) {
      alError(e);
    }
  }, [api, alError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function forzar(id: string, body: Record<string, unknown>, msg: string) {
    setOcupado(true);
    try {
      await api(`tiempos/${encodeURIComponent(id)}`, "POST", body);
      alAviso(msg);
      await cargar();
    } catch (e) {
      alError(e);
    }
    setOcupado(false);
  }

  if (!sedes) return <p role="status">Cargando estado de sedes…</p>;
  const alertas = sedes.filter(x => x.pauseKind === "sin_respuesta" || x.pauseKind === "saturacion" || x.altaDemanda);

  return (
    <section aria-label="Estado de sedes y tiempos" data-testid="admin-tiempos">
      <div className={s.titulo}>
        <h2>Tiempos y saturación de sedes</h2>
        <button className={s.secundario} onClick={() => void cargar()}>Actualizar</button>
      </div>

      {alertas.length > 0 && (
        <div role="alert" className={s.alerta} data-testid="alertas-tiempos-admin">
          <p>
            <strong>Sedes con alerta / alta demanda:</strong>{" "}
            {alertas.map(a => `${a.comercio} (${a.id}: ${a.paused ? a.pauseReason : `+${a.busyExtraMinutes + a.autoBusyExtraMinutes} min`})`).join(" · ")}
          </p>
        </div>
      )}

      <div className={s.rejilla}>
        {sedes.map(x => (
          <article key={x.id} className={s.pedido} data-testid={`admin-sede-${x.id}`}>
            <header className={s.fila}>
              <div><h3>{x.comercio} · {x.name} ({x.id})</h3>
                <span className={s.aux}>Prep: {x.prepEfectivoMin} min · Carga: {x.activosSinRecoger}/{x.capacityActive}</span></div>
              <span className={s.estado}>{x.paused ? "Pausada" : x.altaDemanda ? "Alta demanda" : "Normal"}</span>
            </header>
            <p className={s.aux}>
              7 días: real {x.metricas.prepRealMin || x.metricas.prepDeclaradoMin} min · aceptación {x.metricas.porcentajeAceptacion}% · vencidos {x.metricas.vencidos} · pausa {x.metricas.minutosEnPausa} min
            </p>
            <div className={s.botones}>
              <button type="button" className={s.secundario} disabled={ocupado}
                onClick={() => void forzar(x.id, { accion: "ocupado", extraMin: x.busyExtraMinutes > 0 ? 0 : 20, duracionMin: 30 }, "Modo ocupado actualizado.")}>
                {x.busyExtraMinutes > 0 ? "Quitar ocupado" : "Ocupado +20 min"}
              </button>
              <button type="button" className={x.paused ? s.primario : s.secundario} disabled={ocupado}
                onClick={() => void forzar(x.id, { accion: "pausa", pausar: !x.paused, duracionMin: 30, motivo: "Ajuste desde Administración" }, x.paused ? "Sede reanudada." : "Sede pausada 30 min.")}>
                {x.paused ? "Reanudar" : "Pausar 30 min"}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
