"use client";

import { useCallback, useEffect, useState } from "react";

type ApiFn = <T>(ruta: string, metodo?: string, datos?: unknown) => Promise<T>;

type DatosSistemaAdmin = {
  salud: {
    estado: string;
    baseDatos: string;
    migracionesAlDia: boolean;
    colaSinAtasco: boolean;
    trabajosFallidos: number;
    espacioLibreMb: number | null;
    restauracionSemanal: { ultimoEn: string | null; estado: string | null } | null;
  };
  cola: {
    pendientes: number;
    enProceso: number;
    completados: number;
    fallidosCount: number;
    fallidos: Array<{
      id: string;
      tipo: string;
      estado: string;
      intentos: number;
      maxIntentos: number;
      ultimoError: string | null;
      ejecutarEn: string;
    }>;
  };
  errores: Array<{
    id: string;
    origen: string;
    ruta: string;
    mensaje: string;
    estadoHttp: number | null;
    creadoEn: string;
  }>;
  respaldos: Array<{
    id: string;
    tipo: string;
    estado: string;
    archivo: string;
    sha256: string;
    bytes: number;
    duracionMs: number;
    detalle: string | null;
    creadoEn: string;
  }>;
};

export function SistemaAdmin({
  api,
  alError,
  alAviso,
}: {
  api: ApiFn;
  alError: (e: unknown) => void;
  alAviso: (m: string) => void;
}) {
  const [datos, setDatos] = useState<DatosSistemaAdmin | null>(null);
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const r = await api<DatosSistemaAdmin>("sistema");
      setDatos(r);
    } catch (e) {
      alError(e);
    } finally {
      setCargando(false);
    }
  }, [api, alError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function reintentar(id: string) {
    try {
      await api(`sistema/cola/${id}/reintentar`, "POST", {});
      alAviso("Trabajo reencolado para reintento.");
      await cargar();
    } catch (e) {
      alError(e);
    }
  }

  async function descartar(id: string) {
    try {
      await api(`sistema/cola/${id}`, "DELETE");
      alAviso("Trabajo fallido descartado.");
      await cargar();
    } catch (e) {
      alError(e);
    }
  }

  return (
    <section aria-label="Estado del sistema">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Sistema y operación</h2>
        <button type="button" onClick={() => void cargar()} disabled={cargando}>
          {cargando ? "Actualizando..." : "Actualizar"}
        </button>
      </div>

      {!datos ? (
        <p>Cargando estado del sistema...</p>
      ) : (
        <div style={{ display: "grid", gap: 20 }}>
          <section aria-labelledby="sys-salud-titulo" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 14 }}>
            <h3 id="sys-salud-titulo" style={{ marginTop: 0 }}>Salud del servicio</h3>
            <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
              <li>Estado general: <strong>{datos.salud.estado}</strong></li>
              <li>Base de datos: {datos.salud.baseDatos} · Migraciones al día: {datos.salud.migracionesAlDia ? "sí" : "no"}</li>
              <li>Cola sin atascos: {datos.salud.colaSinAtasco ? "sí" : "no"} · Espacio libre: {datos.salud.espacioLibreMb ?? "—"} MB</li>
              <li>
                Última restauración semanal:{" "}
                {datos.salud.restauracionSemanal?.ultimoEn
                  ? `${datos.salud.restauracionSemanal.estado} (${datos.salud.restauracionSemanal.ultimoEn})`
                  : "sin registro"}
              </li>
            </ul>
          </section>

          <section aria-labelledby="sys-cola-titulo" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 14 }}>
            <h3 id="sys-cola-titulo" style={{ marginTop: 0 }}>Cola de trabajos</h3>
            <p style={{ margin: "0 0 10px" }}>
              Pendientes: <strong>{datos.cola.pendientes}</strong> · En proceso: <strong>{datos.cola.enProceso}</strong> · Completados:{" "}
              <strong>{datos.cola.completados}</strong> · Fallidos: <strong>{datos.cola.fallidosCount}</strong>
            </p>
            {datos.cola.fallidos.length === 0 ? (
              <p style={{ margin: 0, color: "#52525b" }}>Sin trabajos fallidos.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid #d4d4d8" }}>
                      <th style={{ padding: "6px 8px" }}>Tipo</th>
                      <th style={{ padding: "6px 8px" }}>Intentos</th>
                      <th style={{ padding: "6px 8px" }}>Último error</th>
                      <th style={{ padding: "6px 8px" }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datos.cola.fallidos.map(t => (
                      <tr key={t.id} style={{ borderBottom: "1px solid #e4e4e7" }}>
                        <td style={{ padding: "6px 8px" }}>{t.tipo}</td>
                        <td style={{ padding: "6px 8px" }}>{t.intentos}/{t.maxIntentos}</td>
                        <td style={{ padding: "6px 8px" }}>{t.ultimoError ?? "—"}</td>
                        <td style={{ padding: "6px 8px", display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button type="button" onClick={() => void reintentar(t.id)}>Reintentar</button>
                          <button type="button" onClick={() => void descartar(t.id)}>Descartar</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="sys-errores-titulo" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 14 }}>
            <h3 id="sys-errores-titulo" style={{ marginTop: 0 }}>Errores recientes de clientes</h3>
            {datos.errores.length === 0 ? (
              <p style={{ margin: 0, color: "#52525b" }}>Sin errores recientes registrados.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
                {datos.errores.map(err => (
                  <li key={err.id}>
                    <strong>[{err.origen}]</strong> {err.ruta} — {err.mensaje} ({err.creadoEn})
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="sys-respaldos-titulo" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 14 }}>
            <h3 id="sys-respaldos-titulo" style={{ marginTop: 0 }}>Respaldos recientes</h3>
            {datos.respaldos.length === 0 ? (
              <p style={{ margin: 0, color: "#52525b" }}>Sin ejecuciones de respaldo registradas.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid #d4d4d8" }}>
                      <th style={{ padding: "6px 8px" }}>Tipo</th>
                      <th style={{ padding: "6px 8px" }}>Estado</th>
                      <th style={{ padding: "6px 8px" }}>Duración</th>
                      <th style={{ padding: "6px 8px" }}>Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datos.respaldos.map(r => (
                      <tr key={r.id} style={{ borderBottom: "1px solid #e4e4e7" }}>
                        <td style={{ padding: "6px 8px" }}>{r.tipo}</td>
                        <td style={{ padding: "6px 8px" }}>{r.estado}</td>
                        <td style={{ padding: "6px 8px" }}>{r.duracionMs} ms</td>
                        <td style={{ padding: "6px 8px" }}>{r.detalle ?? r.archivo}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
