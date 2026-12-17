"use client";

import Link from "next/link";
import { useState, type ChangeEvent } from "react";

type PlatoPreview = { nombre: string; precioCentimos: number; categoria: string; descripcion: string; foto: string };
type ErrorPreview = { fila: number; motivo: string; crudo: string };

export function AltaComercioCliente() {
  const [paso, setPaso] = useState(1);
  const [razonSocial, setRazonSocial] = useState("");
  const [rucODni, setRucODni] = useState("");
  const [celularCobro, setCelularCobro] = useState("");
  const [cuentaBancaria, setCuentaBancaria] = useState("");
  const [nombreComercial, setNombreComercial] = useState("");
  const [categoria, setCategoria] = useState("Restaurante");
  const [nombreSede, setNombreSede] = useState("Sede principal");
  const [direccion, setDireccion] = useState("");
  const [horario, setHorario] = useState("09:00-22:00");
  const [mediosPago, setMediosPago] = useState<string[]>(["efectivo", "yape"]);
  const [platos, setPlatos] = useState<PlatoPreview[]>([]);
  const [erroresCsv, setErroresCsv] = useState<ErrorPreview[]>([]);
  const [csvTexto, setCsvTexto] = useState("nombre,precio_soles,categoria,descripcion,foto\nPollo a la brasa 1/4,22.50,Brasas,Con papas y ensalada,pollo.webp");
  const [aceptoTerminos, setAceptoTerminos] = useState(false);
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState<{ slug: string; cuentaBancariaEnmascarada: string | null; platosCreados: number } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function previsualizarTexto() {
    setError("");
    const res = await fetch("/api/v1/piloto/alta-comercio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ previsualizarCsv: csvTexto }),
    });
    const d = await res.json();
    if (!res.ok) { setError(d.error || "No se pudo leer la carta."); return; }
    setPlatos(d.validas ?? []);
    setErroresCsv(d.errores ?? []);
  }

  async function subirArchivo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    const fd = new FormData();
    fd.append("archivo", file);
    const res = await fetch("/api/v1/piloto/alta-comercio", { method: "POST", body: fd });
    const d = await res.json();
    if (!res.ok) { setError(d.error || "No se pudo leer el archivo."); return; }
    setPlatos(d.validas ?? []);
    setErroresCsv(d.errores ?? []);
  }

  function alternarMedio(m: string) {
    setMediosPago(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  }

  async function confirmarAlta() {
    setError("");
    setOcupado(true);
    try {
      const res = await fetch("/api/v1/piloto/alta-comercio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmar: true,
          razonSocial,
          rucODni,
          celularCobro,
          cuentaBancaria: cuentaBancaria || undefined,
          nombreComercial,
          categoria,
          nombreSede,
          direccion,
          horario,
          mediosPago,
          platos,
          aceptoTerminos,
          versionLegal: "v1.0-2026-12",
        }),
      });
      const d = await res.json();
      if (!res.ok) { setError(d.error || "No se pudo completar el alta."); return; }
      setResultado(d);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "24px 16px 48px", fontFamily: "system-ui, sans-serif" }}>
      <header style={{ marginBottom: 20 }}>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "#52525b" }}>Alta guiada de comercios · Paso {paso} de 5</p>
        <h1 style={{ margin: "6px 0" }}>Registra tu comercio en Qatu Food</h1>
        <p style={{ margin: 0 }}><Link href="/">Volver al inicio</Link></p>
      </header>

      {error && <p role="alert" style={{ padding: 10, background: "#fef2f2", color: "#991b1b", borderRadius: 8 }}>{error}</p>}

      {resultado ? (
        <section style={{ border: "1px solid #d4d4d8", borderRadius: 10, padding: 16 }}>
          <h2>Registro enviado como borrador</h2>
          <p>Identificador: <strong>{resultado.slug}</strong></p>
          <p>Platos importados: <strong>{resultado.platosCreados}</strong></p>
          {resultado.cuentaBancariaEnmascarada && <p>Cuenta bancaria registrada: <strong>{resultado.cuentaBancariaEnmascarada}</strong></p>}
        </section>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          {paso === 1 && (
            <section aria-label="Paso 1: Datos del negocio" style={{ display: "grid", gap: 10 }}>
              <h2>1. Datos del negocio y cobro</h2>
              <label>Razón social o nombre completo<input value={razonSocial} onChange={e => setRazonSocial(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <label>RUC (11 dígitos) o DNI (8 dígitos)<input value={rucODni} onChange={e => setRucODni(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <label>Celular Yape o Plin (9 dígitos)<input value={celularCobro} onChange={e => setCelularCobro(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <label>Cuenta bancaria opcional (solo para liquidaciones)<input value={cuentaBancaria} onChange={e => setCuentaBancaria(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <button type="button" onClick={() => setPaso(2)}>Continuar al paso 2</button>
            </section>
          )}

          {paso === 2 && (
            <section aria-label="Paso 2: Sede y horario" style={{ display: "grid", gap: 10 }}>
              <h2>2. Sede y horario</h2>
              <label>Nombre comercial<input value={nombreComercial} onChange={e => setNombreComercial(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <label>Categoría<input value={categoria} onChange={e => setCategoria(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <label>Nombre de la sede<input value={nombreSede} onChange={e => setNombreSede(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <label>Dirección en Huamanga<input value={direccion} onChange={e => setDireccion(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <label>Horario de atención<input value={horario} onChange={e => setHorario(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => setPaso(1)}>Atrás</button>
                <button type="button" onClick={() => setPaso(3)}>Continuar al paso 3</button>
              </div>
            </section>
          )}

          {paso === 3 && (
            <section aria-label="Paso 3: Importar carta" style={{ display: "grid", gap: 10 }}>
              <h2>3. Carta (CSV o Excel)</h2>
              <p style={{ margin: 0 }}>
                <a href="/api/v1/piloto/alta-comercio?plantilla=csv">Descargar plantilla CSV</a>
              </p>
              <label>Subir archivo .csv o .xlsx<input type="file" accept=".csv,.xlsx" onChange={subirArchivo} style={{ display: "block", marginTop: 4 }} /></label>
              <label>O pegar contenido CSV<textarea rows={5} value={csvTexto} onChange={e => setCsvTexto(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} /></label>
              <button type="button" onClick={() => void previsualizarTexto()}>Previsualizar carta</button>
              <p style={{ margin: 0 }}>Platos válidos: <strong>{platos.length}</strong> · Filas con error: <strong>{erroresCsv.length}</strong></p>
              {erroresCsv.length > 0 && (
                <ul aria-label="Errores de importación" style={{ color: "#991b1b", margin: 0 }}>
                  {erroresCsv.map(err => <li key={err.fila}>Fila {err.fila}: {err.motivo}</li>)}
                </ul>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => setPaso(2)}>Atrás</button>
                <button type="button" onClick={() => setPaso(4)}>Continuar al paso 4</button>
              </div>
            </section>
          )}

          {paso === 4 && (
            <section aria-label="Paso 4: Medios de pago" style={{ display: "grid", gap: 10 }}>
              <h2>4. Medios de pago</h2>
              {(["efectivo", "yape", "plin"] as const).map(m => (
                <label key={m} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="checkbox" checked={mediosPago.includes(m)} onChange={() => alternarMedio(m)} />
                  <span>{m.toUpperCase()}</span>
                </label>
              ))}
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => setPaso(3)}>Atrás</button>
                <button type="button" onClick={() => setPaso(5)}>Continuar al paso 5</button>
              </div>
            </section>
          )}

          {paso === 5 && (
            <section aria-label="Paso 5: Aceptación de condiciones" style={{ display: "grid", gap: 10 }}>
              <h2>5. Aceptación de condiciones</h2>
              <p style={{ margin: 0 }}>Revisa los <Link href="/legales#terminos-comercios" target="_blank">Términos para comercios</Link> y la <Link href="/legales#privacidad" target="_blank">Política de privacidad</Link>.</p>
              <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={aceptoTerminos} onChange={e => setAceptoTerminos(e.target.checked)} />
                <span>Acepto los términos y condiciones vigentes (v1.0-2026-12)</span>
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => setPaso(4)}>Atrás</button>
                <button type="button" disabled={ocupado} onClick={() => void confirmarAlta()}>
                  {ocupado ? "Registrando..." : "Confirmar alta guiada"}
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
