import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { CSRF_COOKIE } from "@/lib/csrf";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/csrf — emite el token CSRF (double-submit cookie).
 * La cookie es legible por JS a propósito: la cabecera x-csrf-token
 * debe contener el mismo valor (la aplica src/proxy.ts).
 */
export async function GET() {
  const store = await cookies();
  const token = randomBytes(32).toString("hex");
  store.set(CSRF_COOKIE, token, {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12, // 12 h
  });
  return NextResponse.json({ ok: true });
}
