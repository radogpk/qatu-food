"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ETIQUETA_MEDIO_PAGO, type MedioPago } from "../../lib/pagos";

type Direccion = { id: string; etiqueta: string; direccion: string; referencia: string | null };
type PedidoCuenta = { referencia: string; estado: string; fecha: string; comercio: string; slug: string; totalCentimos: number;
  medioPago: MedioPago; modo: "recojo" | "delivery"; productos: { nombre: string; cantidad: number }[] };
type MovimientoSaldo = { id: string; tipo: string; tipoSaldo?: string; centimos?: number; montoCentimos?: number; nota?: string; motivo?: string; venceEn?: string | null; creadoEn: string };
type SaldoCuenta = {
  saldoCentimos: number;
  saldoPromoCentimos?: number;
  saldoSoporteCentimos?: number;
  proximoVencimientoPromo?: string | null;
  movimientos: MovimientoSaldo[];
};
type MarketingCuenta = {
  saldo: SaldoCuenta;
  referidos: { codigo: string; premiados: number; config: { descuentoInvitadoCentimos: number; premioInvitadorCentimos: number; pedidoMinimoCentimos: number } };
  sellos: Array<{ branchId: string; nombreComercio: string; sellos: number; meta: number; descuentoPct: number; venceEn: string | null }>;
  novedades: Array<{ id: string; titulo: string; cuerpo: string; url: string; leidoEn: string | null; creadoEn: string }>;
  consentimiento: { aceptado: boolean };
};
type Perfil = { telefono: string; nombre: string | null; direcciones: Direccion[]; pedidos: PedidoCuenta[] };

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);
const fecha = (v: string) => new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" }).format(new Date(v));
const celularVisible = (n: string) => n.replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3");

async function api<T>(ruta: string, method = "GET", datos?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch("/api/v1/cuenta/" + ruta, { method, cache: "no-store", credentials: "same-origin",
      headers: datos === undefined ? undefined : { "Content-Type": "application/json" }, body: datos === undefined ? undefined : JSON.stringify(datos) });
  } catch { throw new Error("Sin conexión. Vuelve a intentarlo."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error ?? "No se pudo completar la operación."), { estado: r.status });
  return j as T;
}

function Ingreso({ alIngresar }: { alIngresar: () => void }) {
  const [telefono, setTelefono] = useState("");
  const [paso, setPaso] = useState<"telefono" | "codigo">("telefono");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const codigoRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (paso === "codigo") codigoRef.current?.focus(); }, [paso]);

  async function pedir(e: FormEvent) {
    e.preventDefault(); setOcupado(true); setError("");
    try { await api("codigo", "POST", { telefono }); setPaso("codigo"); }
    catch (err) { setError((err as Error).message); } finally { setOcupado(false); }
  }
  async function verificar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const codigo = String(new FormData(e.currentTarget).get("codigo") ?? "");
    setOcupado(true); setError("");
    try { await api("sesion", "POST", { telefono, codigo }); alIngresar(); }
    catch (err) { setError((err as Error).message); } finally { setOcupado(false); }
  }
  return <section className="ayp-cuenta-ingreso" aria-labelledby="titulo-ingreso">
    <h2 id="titulo-ingreso">Ingresa con tu celular</h2>
    <p>Guarda tus direcciones y vuelve a pedir lo de siempre. No necesitas contraseña. Sin cuenta, puedes seguir comprando como invitado.</p>
    {paso === "telefono"
      ? <form className="ayp-formulario" onSubmit={pedir} aria-label="Pedir código">
        <label>Celular<input value={telefono} onChange={e => setTelefono(e.target.value)} inputMode="tel" autoComplete="tel" required maxLength={15} placeholder="9XX XXX XXX"/></label>
        {error && <p className="ayp-pago-rechazo" role="alert">{error}</p>}
        <button className="ayp-boton principal" disabled={ocupado}>{ocupado ? "Enviando…" : "Recibir código"}</button>
      </form>
      : <form className="ayp-formulario" onSubmit={verificar} aria-label="Ingresar código">
        <p>Escribe el código de 6 dígitos enviado al <b>{telefono}</b>.</p>
        <p className="ayp-pago-nota">Versión local: no se envían SMS. El código aparece en la consola del servidor y en /admin, «Correo simulado».</p>
        <label>Código<input ref={codigoRef} name="codigo" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6}/></label>
        {error && <p className="ayp-pago-rechazo" role="alert">{error}</p>}
        <button className="ayp-boton principal" disabled={ocupado}>{ocupado ? "Comprobando…" : "Ingresar"}</button>
        <button type="button" className="ayp-boton secundaria" onClick={() => { setPaso("telefono"); setError(""); }}>Cambiar celular</button>
      </form>}
  </section>;
}

export function Cuenta({ ingresoActivo = true }: { ingresoActivo?: boolean }) {
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [saldo, setSaldo] = useState<SaldoCuenta | null>(null);
  const [mkt, setMkt] = useState<MarketingCuenta | null>(null);
  const [cargando, setCargando] = useState(ingresoActivo);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const cargar = useCallback(async () => {
    try {
      const [p, s, mk] = await Promise.all([
        api<Perfil>("perfil"),
        api<SaldoCuenta>("saldo").catch(() => null),
        api<MarketingCuenta>("marketing").catch(() => null),
      ]);
      setPerfil(p);
      setSaldo(s);
      setMkt(mk);
      setError("");
    }
    catch (e) { setPerfil(null); if ((e as { estado?: number }).estado !== 401) setError((e as Error).message); }
    finally { setCargando(false); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  async function operar(tarea: () => Promise<unknown>, mensaje: string) {
    setOcupado(true); setError(""); setAviso("");
    try { await tarea(); setAviso(mensaje); await cargar(); return true; }
    catch (e) { setError((e as Error).message); return false; } finally { setOcupado(false); }
  }
  async function repetir(ref: string) {
    setOcupado(true); setError(""); setAviso("");
    try {
      const r = await api<{ slug: string; canal: string; cartToken: string; omitidos: string[] }>(`pedidos/${encodeURIComponent(ref)}/repetir`, "POST");
      if (r.omitidos.length) sessionStorage.setItem("ayp.repetir.omitidos", r.omitidos.join(", "));
      window.location.assign(`/${r.canal === "marketplace" ? "vitrina" : "tienda"}/${encodeURIComponent(r.slug)}#carrito=${encodeURIComponent(r.cartToken)}`);
    } catch (e) { setError((e as Error).message); setOcupado(false); }
  }

  if (cargando) return <p role="status">Abriendo tu cuenta…</p>;
  if (!ingresoActivo) {
    return <section aria-label="Compra como invitado">
      <p>El ingreso con código de celular, el saldo y los referidos están desactivados en esta etapa del piloto.</p>
      <p>Puedes seguir explorando y haciendo pedidos como invitado directamente desde la <a href="/">vitrina</a>.</p>
    </section>;
  }
  if (!perfil) return <>{error && <p className="ayp-pago-rechazo" role="alert">{error}</p>}<Ingreso alIngresar={() => { setCargando(true); void cargar(); }}/></>;
  return <div className="ayp-cuenta">
    {error && <p className="ayp-pago-rechazo" role="alert">{error}</p>}
    {aviso && <p className="ayp-cuenta-aviso" role="status">{aviso}</p>}
    <section aria-labelledby="titulo-datos" className="ayp-cuenta-bloque">
      <h2 id="titulo-datos">Tus datos</h2>
      <p>Celular <b>{celularVisible(perfil.telefono)}</b></p>
      <form className="ayp-cuenta-fila" key={perfil.nombre ?? ""} onSubmit={e => { e.preventDefault(); const nombre = String(new FormData(e.currentTarget).get("nombre") ?? ""); void operar(() => api("perfil", "PATCH", { nombre }), "Nombre guardado."); }}>
        <label>Nombre para tus pedidos<input name="nombre" defaultValue={perfil.nombre ?? ""} required minLength={2} maxLength={80} autoComplete="name"/></label>
        <button className="ayp-boton secundaria" disabled={ocupado}>Guardar nombre</button>
      </form>
    </section>

    <section aria-labelledby="titulo-saldo" className="ayp-cuenta-bloque" data-testid="saldo-qatu">
      <h2 id="titulo-saldo">Saldo Qatu</h2>
      <p>Disponible total: <strong data-testid="saldo-monto">{soles(saldo?.saldoCentimos ?? 0)}</strong></p>
      <p className="ayp-pago-nota">
        Saldo promocional: <b>{soles(saldo?.saldoPromoCentimos ?? 0)}</b>
        {saldo?.proximoVencimientoPromo ? ` (vence ${fecha(saldo.proximoVencimientoPromo)}; se gasta primero)` : " (vence a los 60 días)"}
        {" · "}Saldo de soporte: <b>{soles(saldo?.saldoSoporteCentimos ?? 0)}</b> (sin vencimiento)
      </p>
      {saldo && saldo.movimientos.length > 0 && (
        <ul className="ayp-cuenta-lista" aria-label="Movimientos de saldo">
          {saldo.movimientos.map(m => {
            const monto = m.centimos ?? m.montoCentimos ?? 0;
            return (
              <li key={m.id}>
                <div><b>{monto >= 0 ? "+" : "−"}{soles(Math.abs(monto))}</b> · {m.nota ?? m.motivo ?? m.tipo}<br/>
                  <span className="ayp-pago-nota">{fecha(m.creadoEn)}{m.venceEn ? ` · vence ${fecha(m.venceEn)}` : ""}</span></div>
              </li>
            );
          })}
        </ul>
      )}
    </section>

    {mkt && (
      <section aria-labelledby="titulo-invita" className="ayp-cuenta-bloque" data-testid="cuenta-invita">
        <h2 id="titulo-invita">Invita y gana</h2>
        <p>
          Comparte tu código <strong data-testid="codigo-referido">{mkt.referidos.codigo}</strong>: tu amigo recibe{" "}
          <b>{soles(mkt.referidos.config.descuentoInvitadoCentimos)}</b> en su primer pedido (mín.{" "}
          {soles(mkt.referidos.config.pedidoMinimoCentimos)}) y tú ganas{" "}
          <b>{soles(mkt.referidos.config.premioInvitadorCentimos)}</b> de saldo promocional cuando se entrega.
        </p>
        <p className="ayp-pago-nota">Referidos premiados: <b>{mkt.referidos.premiados}</b></p>
      </section>
    )}

    {mkt && mkt.sellos.length > 0 && (
      <section aria-labelledby="titulo-sellos" className="ayp-cuenta-bloque" data-testid="cuenta-sellos">
        <h2 id="titulo-sellos">Tarjetas de sellos</h2>
        <ul className="ayp-cuenta-lista">
          {mkt.sellos.map(s => (
            <li key={s.branchId}>
              <div>
                <b>{s.nombreComercio}</b>: {s.sellos}/{s.meta} sellos ({s.descuentoPct}% de descuento en el siguiente)
                {s.venceEn && <><br/><span className="ayp-pago-nota">Vence {fecha(s.venceEn)}</span></>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    )}

    {mkt && (
      <section aria-labelledby="titulo-novedades" className="ayp-cuenta-bloque" data-testid="cuenta-novedades">
        <h2 id="titulo-novedades">Novedades y consentimiento</h2>
        <label style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.75rem" }}>
          <input
            type="checkbox"
            checked={mkt.consentimiento.aceptado}
            disabled={ocupado}
            onChange={e => void operar(() => api("marketing/consentimiento", "POST", { aceptado: e.target.checked }), "Preferencia de avisos promocionales actualizada.")}
          />
          <span>Acepto recibir avisos promocionales (Ley 29733, opcional y revocable; máx. 1 al día de 09:00 a 21:00)</span>
        </label>
        {mkt.novedades.length === 0 ? <p className="ayp-pago-nota">No tienes novedades por ahora.</p> : (
          <ul className="ayp-cuenta-lista">
            {mkt.novedades.map(n => (
              <li key={n.id}>
                <div><b>{n.titulo}</b><br/>{n.cuerpo}<br/><span className="ayp-pago-nota">{fecha(n.creadoEn)}</span></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    )}

    <section aria-labelledby="titulo-direcciones" className="ayp-cuenta-bloque">
      <h2 id="titulo-direcciones">Direcciones guardadas</h2>
      {perfil.direcciones.length === 0 ? <p>Aún no guardas direcciones.</p>
        : <ul className="ayp-cuenta-lista" aria-label="Direcciones guardadas">{perfil.direcciones.map(d => <li key={d.id}>
          <div><b>{d.etiqueta}</b><br/>{d.direccion}{d.referencia ? <><br/><span className="ayp-pago-nota">{d.referencia}</span></> : null}</div>
          <button className="ayp-boton secundaria" disabled={ocupado} aria-label={`Borrar dirección ${d.etiqueta}`} onClick={() => void operar(() => api("direcciones/" + d.id, "DELETE"), "Dirección borrada.")}>Borrar</button>
        </li>)}</ul>}
      <form className="ayp-formulario" aria-label="Nueva dirección" onSubmit={async e => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        if (await operar(() => api("direcciones", "POST", { etiqueta: f.get("etiqueta"), direccion: f.get("direccion"), referencia: f.get("referencia") || undefined }), "Dirección guardada.")) form.reset();
      }}>
        <label>Nombre corto<input name="etiqueta" required minLength={2} maxLength={30} placeholder="Casa, Trabajo…"/></label>
        <label>Dirección<input name="direccion" required minLength={5} maxLength={160} autoComplete="street-address"/></label>
        <label><span>Referencia <span className="ayp-opcional">(opcional)</span></span><input name="referencia" maxLength={160}/></label>
        <button className="ayp-boton secundaria" disabled={ocupado}>Guardar dirección</button>
      </form>
    </section>

    <section aria-labelledby="titulo-pedidos" className="ayp-cuenta-bloque">
      <h2 id="titulo-pedidos">Tus pedidos</h2>
      {perfil.pedidos.length === 0 ? <p>Los pedidos que hagas con tu cuenta abierta aparecerán aquí.</p>
        : <ul className="ayp-cuenta-lista" aria-label="Historial de pedidos">{perfil.pedidos.map(p => <li key={p.referencia}>
          <div><b>{p.comercio}</b> · {fecha(p.fecha)}<br/>
            <span className="ayp-pago-nota">{p.referencia} · {p.modo === "delivery" ? "Delivery" : "Recojo"} · {ETIQUETA_MEDIO_PAGO[p.medioPago]} · {p.estado}</span><br/>
            {p.productos.map(x => `${x.cantidad} × ${x.nombre}`).join(", ")} · <b>{soles(p.totalCentimos)}</b></div>
          <button className="ayp-boton principal" disabled={ocupado} aria-label={`Volver a pedir ${p.referencia}`} onClick={() => void repetir(p.referencia)}>Volver a pedir</button>
        </li>)}</ul>}
    </section>
    <button className="ayp-boton secundaria" disabled={ocupado} onClick={async () => { await api("sesion", "DELETE").catch(() => {}); setPerfil(null); setAviso(""); }}>Cerrar sesión</button>
  </div>;
}
