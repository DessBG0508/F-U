import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionUser } from "@/lib/auth";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/logout — cierra sesión REVOCANDO el sid actual
 * (la cookie deja de ser válida aunque se conserve una copia).
 */
export async function POST() {
  const user = await getSessionUser();
  await clearSessionCookie();
  if (user) {
    await audit({
      action: AUDIT_ACTIONS.authLogout,
      userId: user.id,
      userEmail: user.email,
    });
  }
  return NextResponse.json({ ok: true });
}
