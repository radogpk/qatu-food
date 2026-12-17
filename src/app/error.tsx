"use client";

import { useEffect } from "react";

export default function ErrorPagina({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    fetch("/api/v1/errores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origen: "web",
        ruta: typeof window !== "undefined" ? window.location.pathname : "/",
        mensaje: error?.message || "Error inesperado en la interfaz",
        requestId: error?.digest,
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <main style={{ maxWidth: 480, margin: "48px auto", padding: "24px", fontFamily: "system-ui, sans-serif", color: "#111827" }}>
      <h1 style={{ fontSize: "1.4rem", marginBottom: 8 }}>Algo salió mal</h1>
      <p style={{ color: "#374151", marginBottom: 16 }}>
        Ocurrió un inconveniente temporal al mostrar esta pantalla. Tu información no se perdió.
      </p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => reset()}
          style={{ background: "#9f1239", color: "#ffffff", border: "none", borderRadius: 10, padding: "10px 18px", fontWeight: 600, cursor: "pointer" }}
        >
          Intentar de nuevo
        </button>
        <a
          href="/"
          style={{ background: "#f3f4f6", color: "#111827", borderRadius: 10, padding: "10px 18px", textDecoration: "none", fontWeight: 600 }}
        >
          Volver al inicio
        </a>
      </div>
    </main>
  );
}
