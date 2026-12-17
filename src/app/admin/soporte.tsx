"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";

type CasoAdmin = {
  id: string;
  referencia: string;
  tipo: string;
  motivo: string;
  descripcion: string | null;
  solicitadoCentimos: number;
  aprobadoCentimos: number;
  formaDevolucion: string | null;
  numeroOperacion: string | null;
  responsable: string;
  estado: string;
  prioridad: string;
  autoResuelto: boolean;
  reclamoId: string | null;
  notasInternas: string | null;
  creadoEn: string;
  sede: string | null;
  comercio: string | null;
  pedidoReferencia: string | null;
  envioReferencia: string | null;
  fotos: number;
};

type AlertaPatron = { tipo: string; clave: string; total: number };
type MetricasSoporte = {
  primeraRespuestaMin: number;
  resolucionMin: number;
  costoComercioCentimos: number;
  costoOperadorCentimos: number;
  costoPlataformaCentimos: number;
};
type ReglasSoporte = {
  autoLimitCents: number;
  autoMax30d: number;
  reportWindowHours: number;
  merchantAcceptMinutes: number;
  slaFirstResponseMinutes: number;
  chatRetentionDays: number;
};
type DatosSoporteAdmin = {
  casos: CasoAdmin[];
  alertas: AlertaPatron[];
  metricas: MetricasSoporte;
  reglas: ReglasSoporte;
};

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);

/** 032 · Bandeja de soporte, compensaciones manuales, escalamiento al Libro, métricas y reglas. */
export function SoporteAdmin({
  api,
  alError,
  alAviso,
}: {
  api: <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;
  alError: (e: unknown) => void;
  alAviso: (msg: string) => void;
}) {
  const [datos, setDatos] = useState<DatosSoporteAdmin | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "abiertos" | "resueltos">("todos");
  const [activoId, setActivoId] = useState<string | null>(null);
  const [escalarId, setEscalarId] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setDatos(await api<DatosSoporteAdmin>("soporte"));
    } catch (e) {
      alError(e);
    }
  }, [api, alError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function resolver(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const montoSoles = Number(f.get("montoSoles") ?? 0);
    setOcupado(true);
    try {
      await api(`soporte/${encodeURIComponent(id)}/resolver`, "POST", {
        estado: f.get("estado"),
        montoAprobadoCentimos: Math.round(montoSoles * 100),
        formaDevolucion: f.get("formaDevolucion"),
        numeroOperacion: String(f.get("numeroOperacion") ?? "").trim() || undefined,
        responsable: f.get("responsable"),
        notaInterna: String(f.get("notaInterna") ?? "").trim() || undefined,
      });
      setActivoId(null);
      alAviso("Caso actualizado.");
      await cargar();
    } catch (err) {
      alError(err);
    }
    setOcupado(false);
  }

  async function escalar(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setOcupado(true);
    try {
      const r = await api<{ numero: string }>(`soporte/${encodeURIComponent(id)}/escalar`, "POST", {
        documentoTipo: f.get("documentoTipo"),
        documentoNumero: f.get("documentoNumero"),
        domicilio: f.get("domicilio"),
        email: f.get("email"),
      });
      setEscalarId(null);
      alAviso(`Caso escalado al Libro de Reclamaciones (${r.numero}).`);
      await cargar();
    } catch (err) {
      alError(err);
    }
    setOcupado(false);
  }

  async function guardarReglas(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setOcupado(true);
    try {
      await api("soporte/reglas", "PUT", {
        autoLimitCents: Math.round(Number(f.get("autoLimitSoles") ?? 60) * 100),
        autoMax30d: Number(f.get("autoMax30d") ?? 3),
        reportWindowHours: Number(f.get("reportWindowHours") ?? 48),
        merchantAcceptMinutes: Number(f.get("merchantAcceptMinutes") ?? 5),
        slaFirstResponseMinutes: Number(f.get("slaFirstResponseMinutes") ?? 15),
        chatRetentionDays: Number(f.get("chatRetentionDays") ?? 90),
      });
      alAviso("Reglas de soporte actualizadas.");
      await cargar();
    } catch (err) {
      alError(err);
    }
    setOcupado(false);
  }

  if (!datos) return <p role="status">Cargando soporte…</p>;

  const visibles = datos.casos.filter(c => {
    if (filtro === "abiertos") return ["abierto", "en_revision", "esperando_comprador"].includes(c.estado);
    if (filtro === "resueltos") return ["resuelto", "rechazado"].includes(c.estado);
    return true;
  });

  return (
    <section aria-label="Soporte e incidencias" data-testid="admin-soporte">
      <div className={s.titulo}>
        <h2>Soporte e incidencias</h2>
        <button className={s.secundario} onClick={() => void cargar()}>Actualizar</button>
      </div>

      <dl className={s.kpis} aria-label="Métricas de soporte">
        <div><dt>1.ª respuesta</dt><dd>{datos.metricas.primeraRespuestaMin} min</dd></div>
        <div><dt>Resolución prom.</dt><dd>{datos.metricas.resolucionMin} min</dd></div>
        <div><dt>Asume comercio</dt><dd>{soles(datos.metricas.costoComercioCentimos)}</dd></div>
        <div><dt>Asume operador</dt><dd>{soles(datos.metricas.costoOperadorCentimos)}</dd></div>
        <div><dt>Asume plataforma</dt><dd>{soles(datos.metricas.costoPlataformaCentimos)}</dd></div>
      </dl>

      {datos.alertas.length > 0 && (
        <div role="alert" className={s.alerta} data-testid="alertas-soporte">
          <p>
            <strong>Alertas de repetición (30 días):</strong>{" "}
            {datos.alertas.map(a => `${a.tipo} ${a.clave} (${a.total} casos)`).join(" · ")}
          </p>
        </div>
      )}

      <div className={s.filtros} role="group" aria-label="Filtrar casos">
        <button aria-pressed={filtro === "todos"} onClick={() => setFiltro("todos")}>Todos ({datos.casos.length})</button>
        <button aria-pressed={filtro === "abiertos"} onClick={() => setFiltro("abiertos")}>Pendientes</button>
        <button aria-pressed={filtro === "resueltos"} onClick={() => setFiltro("resueltos")}>Cerrados</button>
      </div>

      <div className={s.rejilla} data-testid="lista-casos-admin">
        {visibles.map(c => (
          <article key={c.id} className={s.pedido} data-testid={`caso-${c.referencia}`}>
            <header className={s.fila}>
              <div>
                <h3>{c.referencia} · {c.pedidoReferencia ?? c.envioReferencia ?? c.tipo}</h3>
                <span className={s.aux}>{c.comercio ? `${c.comercio} (${c.sede ?? ""}) · ` : ""}{c.motivo} · {c.fotos} foto(s)</span>
              </div>
              <span className={s.estado}>{c.estado}</span>
            </header>
            {c.descripcion && <p>{c.descripcion}</p>}
            <p className={s.aux}>
              Solicitado: {soles(c.solicitadoCentimos)} · Aprobado: {soles(c.aprobadoCentimos)} · Responsable: {c.responsable}
              {c.autoResuelto ? " · Auto-resuelto" : ""}
              {c.numeroOperacion ? ` · Op. ${c.numeroOperacion}` : ""}
            </p>
            <div className={s.botones}>
              <button type="button" className={s.primario} onClick={() => setActivoId(activoId === c.id ? null : c.id)}>
                {activoId === c.id ? "Cerrar gestión" : "Gestionar caso"}
              </button>
              {!c.reclamoId && (
                <button type="button" className={s.secundario} onClick={() => setEscalarId(escalarId === c.id ? null : c.id)}>
                  Escalar al Libro
                </button>
              )}
            </div>

            {activoId === c.id && (
              <form className={s.confirmar} onSubmit={e => void resolver(e, c.id)} data-testid={`form-resolver-${c.referencia}`}>
                <label>Estado
                  <select name="estado" defaultValue={c.estado === "abierto" ? "resuelto" : c.estado}>
                    <option value="resuelto">Resuelto</option>
                    <option value="rechazado">Rechazado</option>
                    <option value="en_revision">En revisión</option>
                    <option value="esperando_comprador">Esperando comprador</option>
                  </select>
                </label>
                <label>Monto aprobado (S/)
                  <input name="montoSoles" type="number" step="0.01" min="0" defaultValue={(c.aprobadoCentimos || c.solicitadoCentimos) / 100} required />
                </label>
                <label>Forma de devolución
                  <select name="formaDevolucion" defaultValue={c.formaDevolucion ?? "saldo_qatu"}>
                    <option value="saldo_qatu">Saldo Qatu</option>
                    <option value="devolucion_yape">Devolución Yape</option>
                    <option value="devolucion_plin">Devolución Plin</option>
                    <option value="sin_devolucion">Sin devolución</option>
                  </select>
                </label>
                <label>N.º de operación (para Yape/Plin)
                  <input name="numeroOperacion" maxLength={40} defaultValue={c.numeroOperacion ?? ""} />
                </label>
                <label>Asume el costo
                  <select name="responsable" defaultValue={c.responsable}>
                    <option value="comercio">Comercio</option>
                    <option value="operador">Operador</option>
                    <option value="plataforma">Plataforma</option>
                  </select>
                </label>
                <label>Nota interna
                  <input name="notaInterna" maxLength={400} defaultValue={c.notasInternas ?? ""} />
                </label>
                <button className={s.primario} disabled={ocupado}>Guardar resolución</button>
              </form>
            )}

            {escalarId === c.id && (
              <form className={s.confirmar} onSubmit={e => void escalar(e, c.id)} data-testid={`form-escalar-${c.referencia}`}>
                <label>Tipo de documento
                  <select name="documentoTipo" defaultValue="DNI">
                    <option value="DNI">DNI</option>
                    <option value="CE">CE</option>
                    <option value="RUC">RUC</option>
                  </select>
                </label>
                <label>N.º de documento<input name="documentoNumero" required maxLength={20} /></label>
                <label>Domicilio<input name="domicilio" required maxLength={160} /></label>
                <label>Correo<input name="email" type="email" required maxLength={120} /></label>
                <button className={s.primario} disabled={ocupado}>Confirmar escalamiento al Libro</button>
              </form>
            )}
          </article>
        ))}
      </div>

      <form className={s.ajustes} onSubmit={e => void guardarReglas(e)} data-testid="form-reglas-soporte" style={{ marginTop: "1.5rem" }}>
        <fieldset className={s.camposCarta}>
          <legend>Reglas de compensación y SLA</legend>
          <label>Tope auto-resolución (S/)<input name="autoLimitSoles" type="number" step="1" min="0" max="500" defaultValue={datos.reglas.autoLimitCents / 100} required /></label>
          <label>Máx. auto-resoluciones (30 días)<input name="autoMax30d" type="number" min="0" max="20" defaultValue={datos.reglas.autoMax30d} required /></label>
          <label>Ventana de reporte (horas)<input name="reportWindowHours" type="number" min="1" max="720" defaultValue={datos.reglas.reportWindowHours} required /></label>
          <label>Tiempo máx. aceptación local (min)<input name="merchantAcceptMinutes" type="number" min="1" max="60" defaultValue={datos.reglas.merchantAcceptMinutes} required /></label>
          <label>SLA 1.ª respuesta (min)<input name="slaFirstResponseMinutes" type="number" min="1" max="240" defaultValue={datos.reglas.slaFirstResponseMinutes} required /></label>
          <label>Retención de chat (días)<input name="chatRetentionDays" type="number" min="7" max="365" defaultValue={datos.reglas.chatRetentionDays} required /></label>
        </fieldset>
        <button className={s.primario} disabled={ocupado}>Guardar reglas</button>
      </form>
    </section>
  );
}
