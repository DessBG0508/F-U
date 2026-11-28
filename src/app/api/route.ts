import { NextResponse } from "next/server";

/** AUDITORÍA L3 — endpoint raíz informativo (antes "Hello, world!"). */
export async function GET() {
  return NextResponse.json({
    name: "F&U Perfumes API",
    status: "ok",
    time: new Date().toISOString(),
  });
}
