"use client";

import { useCallback, useEffect, useState } from "react";

type ApiFn = <T>(ruta: string, metodo?: string, datos?: unknown) => Promise<T>;

type DatosPilotoAdmin = {
  config: {
    activo: boolean;
    poligono: Array<{ lat: number; lng: number }>;
    metaComercios: number;
    metaRepartidores: number;
    codigoInvitacion?: string;
    comerciosActivos: number;
    repartidoresActivos: number;
  };
  espera: Array<{ id: string; contacto: string; direccion: string; nota: string; creadoEn: string }>;
  documentos: Array<{
    riderId: string;
    nombre: string;
    login: string;
    vehiculo: string;
    estadoDocs: string;
    motivo: string | null;
    capacitacionCompleta: boolean;
    documentos: Array<{ id: string; tipo: string; estado: string; creadoEn: string }>;
  }>;
  totp: { habilitado: boolean; codigosDisponibles: number };
};

export function PilotoAdmin({
  api,
  alError,
  alAviso,
}: {
  api: ApiFn;
  alError: (e: unknown) => void;
  alAviso: (m: string) => void;
}) {
  const [datos, setDatos] = useState<DatosPilotoAdmin | null>(null);
  const [metaCom, setMetaCom] = useState("20");
  const [metaRep, setMetaRep] = useState("15");
  const [codigoInv, setCodigoInv] = useState("");
  const [pass2fa, setPass2fa] = useState("");
  const [codActual2fa, setCodActual2fa] = useState("");
  const [codConfirm2fa, setCodConfirm2fa] = useState("");
  const [totpPendiente, setTotpPendiente] = useState<{ secreto: string; otpauthUri: string } | null>(null);
  const [codigosRec, setCodigosRec] = useState<string[] | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await api<DatosPilotoAdmin>("piloto");
      setDatos(r);
      setMetaCom(String(r.config.metaComercios));
      setMetaRep(String(r.config.metaRepartidores));
      setCodigoInv(r.config.codigoInvitacion ?? "");
    } catch (e) {
      alError(e);
    }
  }, [api, alError]);

  useEffect(() => { void cargar(); }, [cargar]);

  async function guardarMetas() {
    try {
      await api("piloto/zona", "PUT", {
        metaComercios: Number(metaCom) || 20,
        metaRepartidores: Number(metaRep) || 15,
      });
      alAviso("Metas y zona del piloto actualizadas.");
      await cargar();
    } catch (e) { alError(e); }
  }

  async function decidirDocs(riderId: string, decision: "aprobado" | "rechazado") {
    try {
      await api(`piloto/repartidores/${riderId}/revisar`, "POST", {
        decision,
        motivo: decision === "rechazado" ? "Documento ilegible o vencido" : undefined,
      });
      alAviso(decision === "aprobado" ? "Documentos aprobados." : "Documentos rechazados (borrado en 30 días).");
      await cargar();
    } catch (e) { alError(e); }
  }

  async function marcarCapacitacion(riderId: string) {
    try {
      await api(`piloto/repartidores/${riderId}/capacitacion`, "POST", {
        efectivo: true,
        seguridad: true,
        trato: true,
      });
      alAviso("Capacitación marcada como completa.");
      await cargar();
    } catch (e) { alError(e); }
  }

  async function iniciar2FA() {
    try {
      const cuerpo = datos?.totp.habilitado ? { password: pass2fa, codigoActual: codActual2fa } : {};
      const r = await api<{ secreto: string; otpauthUri: string }>("seguridad/2fa", "POST", cuerpo);
      setTotpPendiente(r);
      setCodigosRec(null);
      alAviso("Secreto 2FA generado. Confírmalo con un código de tu app.");
    } catch (e) { alError(e); }
  }

  async function confirmar2FA() {
    try {
      const r = await api<{ codigosRecuperacion: string[] }>("seguridad/2fa/confirmar", "POST", { codigo: codConfirm2fa });
      setCodigosRec(r.codigosRecuperacion);
      setTotpPendiente(null);
      setPass2fa("");
      setCodActual2fa("");
      setCodConfirm2fa("");
      alAviso("2FA TOTP activado. Guarda tus códigos de recuperación.");
      await cargar();
    } catch (e) { alError(e); }
  }

  if (!datos) return <p>Cargando piloto...</p>;

  return (
    <section aria-label="Piloto, documentos y seguridad">
      <h2>Piloto en Huamanga y seguridad</h2>

      <div style={{ display: "grid", gap: 18 }}>
        <section aria-labelledby="piloto-metas" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 14 }}>
          <h3 id="piloto-metas" style={{ marginTop: 0 }}>Metas de lanzamiento y zona</h3>
          <p>
            Comercios activos: <strong>{datos.config.comerciosActivos}</strong> / {datos.config.metaComercios} · Repartidores habilitados:{" "}
            <strong>{datos.config.repartidoresActivos}</strong> / {datos.config.metaRepartidores}
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
            <label>Meta comercios<input type="number" min={1} max={500} value={metaCom} onChange={e => setMetaCom(e.target.value)} style={{ display: "block", width: 100 }} /></label>
            <label>Meta repartidores<input type="number" min={1} max={500} value={metaRep} onChange={e => setMetaRep(e.target.value)} style={{ display: "block", width: 100 }} /></label>
            <button type="button" onClick={() => void guardarMetas()}>Guardar metas</button>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end", marginTop: 12 }}>
            <label>Código de invitación (ensayo público)<input type="text" maxLength={40} value={codigoInv} onChange={e => setCodigoInv(e.target.value)} style={{ display: "block", width: 220 }} /></label>
            <button type="button" onClick={() => void (async () => {
              try {
                await api("piloto/invitacion", "POST", { codigo: codigoInv });
                alAviso("Código de invitación actualizado.");
                await cargar();
              } catch (e) { alError(e); }
            })()}>Guardar código</button>
          </div>
        </section>

        <section aria-labelledby="piloto-docs" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 14 }}>
          <h3 id="piloto-docs" style={{ marginTop: 0 }}>Documentos de repartidores (cifrados) y capacitación</h3>
          {datos.documentos.length === 0 ? <p>Sin repartidores registrados.</p> : (
            <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 10 }}>
              {datos.documentos.map(r => (
                <li key={r.riderId}>
                  <strong>{r.nombre}</strong> ({r.login}, {r.vehiculo}) — Docs: <strong>{r.estadoDocs}</strong> · Capacitación:{" "}
                  <strong>{r.capacitacionCompleta ? "completa" : "pendiente"}</strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    {r.documentos.map(d => (
                      <a key={d.id} href={`/api/v1/admin/piloto/documentos/${d.id}`} target="_blank" rel="noreferrer">
                        Ver {d.tipo}
                      </a>
                    ))}
                    <button type="button" onClick={() => void decidirDocs(r.riderId, "aprobado")}>Aprobar docs</button>
                    <button type="button" onClick={() => void decidirDocs(r.riderId, "rechazado")}>Rechazar docs</button>
                    {!r.capacitacionCompleta && (
                      <button type="button" onClick={() => void marcarCapacitacion(r.riderId)}>Completar capacitación</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="piloto-espera" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 14 }}>
          <h3 id="piloto-espera" style={{ marginTop: 0 }}>Lista de espera fuera de zona ({datos.espera.length})</h3>
          {datos.espera.length === 0 ? <p>Sin solicitudes fuera de zona.</p> : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {datos.espera.slice(0, 20).map(e => (
                <li key={e.id}><strong>{e.contacto}</strong> — {e.direccion} ({e.creadoEn})</li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="piloto-2fa" style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 14 }}>
          <h3 id="piloto-2fa" style={{ marginTop: 0 }}>Verificación en dos pasos (2FA TOTP)</h3>
          <p>Estado: <strong>{datos.totp.habilitado ? "activo" : "inactivo"}</strong> · Códigos de recuperación disponibles: <strong>{datos.totp.codigosDisponibles}</strong></p>
          {datos.totp.habilitado && !totpPendiente && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <label>Contraseña actual<input type="password" value={pass2fa} onChange={e => setPass2fa(e.target.value)} style={{ display: "block" }} /></label>
              <label>Código 2FA o recuperación actual<input value={codActual2fa} onChange={e => setCodActual2fa(e.target.value)} style={{ display: "block" }} /></label>
            </div>
          )}
          {!totpPendiente && (
            <button type="button" onClick={() => void iniciar2FA()}>
              {datos.totp.habilitado ? "Reiniciar secreto TOTP" : "Activar 2FA TOTP"}
            </button>
          )}
          {totpPendiente && (
            <div style={{ marginTop: 12, padding: 10, background: "#f4f4f5", borderRadius: 8 }}>
              <p style={{ margin: "0 0 6px" }}>Secreto Base32: <code>{totpPendiente.secreto}</code></p>
              <p style={{ margin: "0 0 8px", wordBreak: "break-all" }}>URI: <code>{totpPendiente.otpauthUri}</code></p>
              <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
                <label>Código de 6 dígitos<input value={codConfirm2fa} onChange={e => setCodConfirm2fa(e.target.value)} inputMode="numeric" style={{ display: "block" }} /></label>
                <button type="button" onClick={() => void confirmar2FA()}>Confirmar 2FA</button>
              </div>
            </div>
          )}
          {codigosRec && (
            <div style={{ marginTop: 12, padding: 10, background: "#f4f4f5", borderRadius: 8 }}>
              <p style={{ margin: "0 0 4px" }}>Códigos de recuperación (un solo uso):</p>
              <ul style={{ margin: 0, columns: 2 }}>
                {codigosRec.map(c => <li key={c}><code>{c}</code></li>)}
              </ul>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
