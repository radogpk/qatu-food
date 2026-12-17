"use client";
import { MARCA, PREFIJO_REFERENCIA } from '../../marca';

import { type FormEvent, useEffect, useRef, useState } from "react";
import { nuevoIntento } from "../../compra/carrito";

type Sede = { id: string; nombre: string; direccion: string };
type ComercioLibro = { slug: string; nombre: string; razonSocial: string | null; ruc: string | null; sedes: Sede[] };
type Plataforma = { razonSocial: string; ruc: string | null; domicilio: string; nombreComercial: string };
type Registro = { numero: string; venceEl: string; token: string };

const fechaLarga = (dia: string) => new Intl.DateTimeFormat("es-PE", { dateStyle: "long", timeZone: "UTC" }).format(new Date(dia + "T12:00:00Z"));

export function FormularioReclamacion({ plataforma, comercios, inicial }: { plataforma: Plataforma; comercios: ComercioLibro[]; inicial: string }) {
  const [destino, setDestino] = useState(inicial);
  const [sede, setSede] = useState("");
  const [menor, setMenor] = useState(false);
  const [documento, setDocumento] = useState("DNI");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [registro, setRegistro] = useState<Registro | null>(null);
  const intento = useRef("");
  const confirmacion = useRef<HTMLDivElement>(null);
  const aviso = useRef<HTMLParagraphElement>(null);

  useEffect(() => { intento.current = nuevoIntento(); }, []);
  useEffect(() => { if (registro) confirmacion.current?.focus(); }, [registro]);
  useEffect(() => { if (error) aviso.current?.focus(); }, [error]);

  const comercio = comercios.find(c => c.slug === destino);
  const sedeVista = comercio ? comercio.sedes.find(s => s.id === sede) ?? comercio.sedes[0] : null;
  const proveedor = comercio
    ? { razonSocial: comercio.razonSocial ?? comercio.nombre, ruc: comercio.ruc, domicilio: sedeVista?.direccion ?? "", nombre: comercio.nombre }
    : { razonSocial: plataforma.razonSocial, ruc: plataforma.ruc, domicilio: plataforma.domicilio, nombre: plataforma.nombreComercial };

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const campo = (n: string) => String(f.get(n) ?? "").trim();
    const monto = campo("monto").replace(",", ".");
    if (monto && !/^\d{1,6}(\.\d{1,2})?$/.test(monto)) { setError("Escribe el monto en soles, por ejemplo 25.50."); return; }
    setEnviando(true); setError("");
    try {
      const respuesta = await fetch("/api/v1/reclamaciones", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intento: intento.current, proveedor: destino, sede: comercio ? sedeVista?.id ?? null : null,
          tipo: campo("tipo"), bienTipo: campo("bienTipo"),
          montoCentimos: monto ? Math.round(Number(monto) * 100) : null,
          descripcionBien: campo("descripcionBien"), pedidoReferencia: campo("pedidoReferencia") || null,
          detalle: campo("detalle"), pedido: campo("pedido"), declaracion: f.get("declaracion") === "si",
          consumidor: {
            nombre: campo("nombre"), documentoTipo: campo("documentoTipo"), documentoNumero: campo("documentoNumero"),
            domicilio: campo("domicilio"), telefono: campo("telefono") || null, email: campo("email"),
            menorDeEdad: menor, apoderado: menor ? campo("apoderado") : null,
          },
        }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) { setError(datos.error ?? "No se pudo registrar la hoja. Vuelve a intentarlo."); return; }
      setRegistro(datos);
      intento.current = nuevoIntento();
    } catch {
      setError("Sin conexión. Tus datos siguen en el formulario; vuelve a enviar cuando tengas señal.");
    } finally {
      setEnviando(false);
    }
  }

  if (registro) {
    return <div className="ayp-libro-hecho" ref={confirmacion} tabIndex={-1} role="status">
      <h2>Hoja registrada N.° {registro.numero}</h2>
      <p>El proveedor debe responderte a más tardar el <b>{fechaLarga(registro.venceEl)}</b> (15 días hábiles).</p>
      <p>Guarda tu copia: ábrela, imprímela o guárdala como PDF. En esta versión local la copia por correo queda en una bandeja de prueba y no se envía.</p>
      <div className="ayp-libro-acciones">
        <a className="ayp-boton principal" href={`/libro-de-reclamaciones/hoja/${registro.token}`}>Ver mi hoja de reclamación</a>
        <button type="button" className="ayp-boton secundaria" onClick={() => setRegistro(null)}>Registrar otra hoja</button>
      </div>
    </div>;
  }

  return <form className="ayp-libro" aria-label="Hoja de reclamación" onSubmit={enviar} noValidate={false}>
    <fieldset>
      <legend>1. Proveedor</legend>
      <label>¿A quién diriges la hoja?
        <select name="proveedor" value={destino} onChange={e => { setDestino(e.target.value); setSede(""); }}>
          <option value="AYP">{MARCA.nombre} · servicio de la plataforma</option>
          {comercios.map(c => <option key={c.slug} value={c.slug}>{c.nombre}</option>)}
        </select>
      </label>
      {comercio && comercio.sedes.length > 1 && <label>Sede
        <select name="sede" value={sedeVista?.id} onChange={e => setSede(e.target.value)}>
          {comercio.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre} · {s.direccion}</option>)}
        </select>
      </label>}
      <dl className="ayp-libro-proveedor">
        <div><dt>Razón social</dt><dd>{proveedor.razonSocial}</dd></div>
        <div><dt>RUC</dt><dd>{proveedor.ruc ?? "Pendiente de registro"}</dd></div>
        <div><dt>Domicilio</dt><dd>{proveedor.domicilio}</dd></div>
      </dl>
    </fieldset>

    <fieldset>
      <legend>2. Tus datos</legend>
      <label>Nombre completo<input name="nombre" required minLength={3} maxLength={120} autoComplete="name"/></label>
      <div className="ayp-libro-fila">
        <label>Tipo de documento
          <select name="documentoTipo" value={documento} onChange={e => setDocumento(e.target.value)}>
            <option value="DNI">DNI</option><option value="CE">Carné de extranjería</option><option value="Pasaporte">Pasaporte</option>
          </select>
        </label>
        <label>Número de documento<input name="documentoNumero" required inputMode={documento === "DNI" ? "numeric" : "text"}
          pattern={documento === "DNI" ? "[0-9]{8}" : "[A-Za-z0-9]{6,12}"} maxLength={12}/></label>
      </div>
      <label>Domicilio<input name="domicilio" required minLength={5} maxLength={200} autoComplete="street-address"/></label>
      <div className="ayp-libro-fila">
        <label>Correo electrónico<input name="email" type="email" required maxLength={160} autoComplete="email"/></label>
        <label><span>Teléfono <span className="ayp-opcional">(opcional)</span></span><input name="telefono" type="tel" maxLength={20} autoComplete="tel"/></label>
      </div>
      <label className="ayp-libro-marca"><input type="checkbox" checked={menor} onChange={e => setMenor(e.target.checked)}/> Soy menor de edad</label>
      {menor && <label>Nombre del padre, madre o apoderado<input name="apoderado" required minLength={3} maxLength={120}/></label>}
    </fieldset>

    <fieldset>
      <legend>3. Producto o servicio</legend>
      <div className="ayp-libro-opciones" role="radiogroup" aria-label="Tipo de bien">
        <label><input type="radio" name="bienTipo" value="producto" required/> Producto</label>
        <label><input type="radio" name="bienTipo" value="servicio"/> Servicio</label>
      </div>
      <label>Descripción<input name="descripcionBien" required minLength={3} maxLength={500} placeholder="Ej.: 1/4 de pollo con papas, delivery del sábado"/></label>
      <div className="ayp-libro-fila">
        <label><span>Monto reclamado en soles <span className="ayp-opcional">(opcional)</span></span><input name="monto" inputMode="decimal" maxLength={9}/></label>
        <label><span>Código del pedido <span className="ayp-opcional">(opcional)</span></span><input name="pedidoReferencia" maxLength={40} placeholder={`${PREFIJO_REFERENCIA}-…`}/></label>
      </div>
    </fieldset>

    <fieldset>
      <legend>4. Detalle</legend>
      <div className="ayp-libro-opciones ayp-libro-tipos" role="radiogroup" aria-label="Tipo de hoja">
        <label><input type="radio" name="tipo" value="reclamo" required/> <span><b>Reclamo</b> · disconformidad con el producto o servicio.</span></label>
        <label><input type="radio" name="tipo" value="queja"/> <span><b>Queja</b> · malestar con la atención, no relacionado con el producto o servicio.</span></label>
      </div>
      <label>¿Qué pasó?<textarea name="detalle" required minLength={10} maxLength={3000} rows={5}/></label>
      <label>¿Qué solicitas al proveedor?<textarea name="pedido" required minLength={5} maxLength={1000} rows={3}/></label>
    </fieldset>

    <label className="ayp-libro-marca"><input type="checkbox" name="declaracion" value="si" required/> Declaro que los datos consignados son verdaderos.</label>
    {error && <p className="ayp-libro-error" role="alert" tabIndex={-1} ref={aviso}>{error}</p>}
    <button className="ayp-boton principal" disabled={enviando}>{enviando ? "Registrando…" : "Registrar hoja de reclamación"}</button>
    <p className="ayp-libro-nota">Tus datos se usan solo para atender esta hoja. <a href="/tratamiento-de-datos">Cómo tratamos tus datos</a>.</p>
  </form>;
}
