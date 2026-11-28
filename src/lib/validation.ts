/**
 * Validación de entradas con zod — F&U Perfumes.
 *
 * TODA ruta mutante (POST/PUT/PATCH/DELETE) debe parsear su cuerpo con
 * `validateBody(req, schema)`: si el JSON o el shape no cuadran, se
 * devuelve 400 sin llegar a la lógica de negocio.
 */

import { NextRequest, NextResponse } from "next/server";
import type { ZodType } from "zod";

export type Validated<T> =
  | { ok: true; data: T }
  | { ok: false; response: NextResponse };

export async function validateBody<T>(
  req: NextRequest,
  schema: ZodType<T>
): Promise<Validated<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Cuerpo JSON inválido" },
        { status: 400 }
      ),
    };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

/** Esquema compartido de los campos anti-bot (honeypot + tiempo + Turnstile). */
import { z } from "zod";

export const botFieldsSchema = {
  hp: z.string().max(200).optional(),
  ft: z.number().min(0).max(3_600_000).optional(),
  turnstileToken: z.string().max(2048).optional(),
} as const;
