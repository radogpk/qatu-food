import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { env } from "./entorno.ts";

export const COOKIE_DISPOSITIVO = "qf_dev";

function secretoDispositivo(): string {
  return env("PASARELA_SECRETO") || env("SECRETO_SESION") || "qatu-dev-secreto-local";
}

function firmar(id: string): string {
  return createHmac("sha256", secretoDispositivo()).update("qf_dev:" + id).digest("base64url");
}

export function verificarCookieDispositivo(valor?: string | null): string | null {
  if (!valor || typeof valor !== "string") return null;
  const [id, sig] = valor.split(".");
  if (!id || !sig || !/^[a-f0-9]{24,64}$/.test(id)) return null;
  const esperada = firmar(id);
  const a = Buffer.from(sig);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return id;
}

export function obtenerDispositivoSoloLectura(request: {
  headers: Headers;
  cookies?: { get(name: string): { value: string } | undefined };
}): string | null {
  let cookieVal = request.cookies?.get(COOKIE_DISPOSITIVO)?.value;
  if (!cookieVal) {
    const raw = request.headers.get("cookie") ?? "";
    const m = raw.match(/(?:^|;\s*)qf_dev=([^;]+)/);
    if (m) cookieVal = decodeURIComponent(m[1]);
  }
  const verificado = verificarCookieDispositivo(cookieVal);
  if (verificado) return verificado;
  const hdr = request.headers.get("x-qf-device")?.trim();
  if (hdr && /^[A-Za-z0-9_-]{12,64}$/.test(hdr)) return hdr;
  return null;
}

export function obtenerOCrearDispositivo(request: NextRequest): {
  id: string;
  valorCookie: string;
  esNuevo: boolean;
} {
  const cookieVal = request.cookies.get(COOKIE_DISPOSITIVO)?.value;
  const verificado = verificarCookieDispositivo(cookieVal);
  if (verificado) {
    return { id: verificado, valorCookie: cookieVal!, esNuevo: false };
  }
  const hdr = request.headers.get("x-qf-device")?.trim();
  if (hdr && /^[A-Za-z0-9_-]{12,64}$/.test(hdr)) {
    return { id: hdr, valorCookie: `${hdr}.${firmar(hdr)}`, esNuevo: false };
  }
  const nuevoId = randomBytes(16).toString("hex");
  return { id: nuevoId, valorCookie: `${nuevoId}.${firmar(nuevoId)}`, esNuevo: true };
}

export function ponerCookieDispositivo(response: Response | NextResponse, request: NextRequest, valorCookie: string) {
  const https = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const secure = process.env.NODE_ENV === "production" && https;
  if ("cookies" in response && typeof response.cookies?.set === "function") {
    response.cookies.set({
      name: COOKIE_DISPOSITIVO,
      value: valorCookie,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 365 * 86_400,
      secure,
    });
  } else {
    const cookieStr = `${COOKIE_DISPOSITIVO}=${valorCookie}; Path=/; Max-Age=${365 * 86_400}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
    response.headers.append("Set-Cookie", cookieStr);
  }
}
