/**
 * STORE DE EMAILS (dual-backend) — F&U Perfumes.
 *
 * Acceso a datos de la infraestructura de email con TRES backends
 * intercambiables (mismo patrón que data.ts):
 *   postgres (Supabase SQL directo) · supabase (REST) · local (Prisma/SQLite)
 *
 * Mapa de columnas Postgres ↔ Prisma (docs/email-schema-note.md):
 *   to → to_email · text → text_body · payload jsonb ↔ String JSON
 */

import { pgQuery, pgQueryRead } from "@/lib/pg";
import { DATA_BACKEND } from "@/lib/data";
import { isSupabaseEnabled, supabaseAdmin } from "@/lib/supabase";

// Lecturas de email → read replica si está configurada (patrón pg.ts)
function pgReadEmails(text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  return pgQueryRead(text, params);
}

export type RowEmailMessage = {
  id: string;
  to: string;
  subject: string;
  template: string;
  category: string;
  status: string;
  provider: string;
  providerId: string | null;
  error: string | null;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  payload: string;
  html: string;
  text: string;
  opens: number;
  clicks: number;
  lastOpenAt: string | null;
  lastClickAt: string | null;
  userId: string | null;
  orderId: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RowEmailEvent = {
  id: string;
  messageId: string;
  type: string;
  url: string | null;
  userAgent: string;
  ip: string | null;
  createdAt: string;
};

export type EmailInsertInput = {
  to: string;
  subject: string;
  template: string;
  category: string;
  payload: string; // JSON serializado
  html: string;
  text: string;
  userId?: string | null;
  orderId?: string | null;
};

/* =====================================================================
 * EMAIL_MESSAGES
 * ===================================================================== */

type PGEEmail = Record<string, unknown>;

function pgEmail(r: PGEEmail): RowEmailMessage {
  return {
    id: String(r.id),
    to: String(r.to_email ?? ""),
    subject: String(r.subject ?? ""),
    template: String(r.template ?? ""),
    category: String(r.category ?? "transaccional"),
    status: String(r.status ?? "pending"),
    provider: String(r.provider ?? "dev"),
    providerId: (r.provider_id as string) ?? null,
    error: (r.error as string) ?? null,
    attempts: Number(r.attempts ?? 0),
    maxAttempts: Number(r.max_attempts ?? 5),
    nextAttemptAt: new Date(r.next_attempt_at as string).toISOString(),
    payload:
      typeof r.payload === "string" ? r.payload : JSON.stringify(r.payload ?? {}),
    html: String(r.html ?? ""),
    text: String(r.text_body ?? ""),
    opens: Number(r.opens ?? 0),
    clicks: Number(r.clicks ?? 0),
    lastOpenAt: r.last_open_at ? new Date(r.last_open_at as string).toISOString() : null,
    lastClickAt: r.last_click_at ? new Date(r.last_click_at as string).toISOString() : null,
    userId: (r.user_id as string) ?? null,
    orderId: (r.order_id as string) ?? null,
    sentAt: r.sent_at ? new Date(r.sent_at as string).toISOString() : null,
    createdAt: new Date(r.created_at as string).toISOString(),
    updatedAt: new Date(r.updated_at as string).toISOString(),
  };
}

export async function insertEmailMessage(input: EmailInsertInput): Promise<RowEmailMessage> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGEEmail>(
      `insert into email_messages (to_email, subject, template, category, payload, html, text_body, user_id, order_id)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9) returning *`,
      [
        input.to.toLowerCase(),
        input.subject,
        input.template,
        input.category,
        input.payload,
        input.html,
        input.text,
        input.userId ?? null,
        input.orderId ?? null,
      ]
    );
    return pgEmail(rows[0]);
  }

  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) throw new Error("Supabase no configurado");
    const { data, error } = await sb
      .from("email_messages")
      .insert({
        to_email: input.to.toLowerCase(),
        subject: input.subject,
        template: input.template,
        category: input.category,
        payload: JSON.parse(input.payload) as object,
        html: input.html,
        text_body: input.text,
        user_id: input.userId ?? null,
        order_id: input.orderId ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return pgEmail(data as PGEEmail);
  }

  const { db } = await import("@/lib/db");
  const row = await db.emailMessage.create({
    data: {
      to: input.to.toLowerCase(),
      subject: input.subject,
      template: input.template,
      category: input.category,
      payload: input.payload,
      html: input.html,
      text: input.text,
      userId: input.userId ?? null,
      orderId: input.orderId ?? null,
    },
  });
  return prismaEmail(row);
}

type PrismaEmailRow = {
  id: string; to: string; subject: string; template: string; category: string;
  status: string; provider: string; providerId: string | null; error: string | null;
  attempts: number; maxAttempts: number; nextAttemptAt: Date; payload: string;
  html: string; text: string; opens: number; clicks: number;
  lastOpenAt: Date | null; lastClickAt: Date | null; userId: string | null;
  orderId: string | null; sentAt: Date | null; createdAt: Date; updatedAt: Date;
};

function prismaEmail(r: PrismaEmailRow): RowEmailMessage {
  return {
    id: r.id, to: r.to, subject: r.subject, template: r.template,
    category: r.category, status: r.status, provider: r.provider,
    providerId: r.providerId, error: r.error, attempts: r.attempts,
    maxAttempts: r.maxAttempts, nextAttemptAt: r.nextAttemptAt.toISOString(),
    payload: r.payload, html: r.html, text: r.text, opens: r.opens,
    clicks: r.clicks,
    lastOpenAt: r.lastOpenAt?.toISOString() ?? null,
    lastClickAt: r.lastClickAt?.toISOString() ?? null,
    userId: r.userId, orderId: r.orderId,
    sentAt: r.sentAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
  };
}

/**
 * Reclama emails vencidos para procesar. En Postgres el claim es atómico
 * (FOR UPDATE SKIP LOCKED) — seguro con N workers; en local basta el
 * barrido (un solo proceso).
 */
export async function claimDueEmails(limit = 10): Promise<RowEmailMessage[]> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGEEmail>(
      `update email_messages
         set attempts = attempts + 1, updated_at = now()
       where id in (
         select id from email_messages
          where status = 'pending' and next_attempt_at <= now()
          order by next_attempt_at asc
          limit $1
          for update skip locked
       )
       returning *`,
      [limit]
    );
    return rows.map(pgEmail);
  }

  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return [];
    const now = new Date().toISOString();
    const { data, error } = await sb
      .from("email_messages")
      .select("*")
      .eq("status", "pending")
      .lte("next_attempt_at", now)
      .order("next_attempt_at", { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    const claimed: RowEmailMessage[] = [];
    for (const row of (data ?? []) as PGEEmail[]) {
      // Incremento de intento por mensaje (REST no soporta SKIP LOCKED)
      const { data: upd, error: updErr } = await sb
        .from("email_messages")
        .update({ attempts: Number(row.attempts ?? 0) + 1, updated_at: now })
        .eq("id", String(row.id))
        .eq("status", "pending") // solo si sigue pendiente
        .select("*");
      if (!updErr && upd && (upd as PGEEmail[])[0]) {
        claimed.push(pgEmail((upd as PGEEmail[])[0]));
      }
    }
    return claimed;
  }

  const { db } = await import("@/lib/db");
  const now = new Date();
  const due = await db.emailMessage.findMany({
    where: { status: "pending", nextAttemptAt: { lte: now } },
    orderBy: { nextAttemptAt: "asc" },
    take: limit,
  });
  const claimed: RowEmailMessage[] = [];
  for (const row of due) {
    const updated = await db.emailMessage.update({
      where: { id: row.id, status: "pending" },
      data: { attempts: { increment: 1 } },
    }).catch(() => null);
    if (updated) claimed.push(prismaEmail(updated));
  }
  return claimed;
}

export type EmailStatusPatch = {
  status: "pending" | "sent" | "failed" | "cancelled";
  provider?: string;
  providerId?: string | null;
  error?: string | null;
  nextAttemptAt?: string; // para reintentos (backoff)
  sentAt?: string;
};

export async function patchEmailMessage(
  id: string,
  patch: EmailStatusPatch
): Promise<void> {
  if (DATA_BACKEND === "postgres") {
    const sets: string[] = ["updated_at = now()"];
    const params: unknown[] = [];
    const add = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    add("status", patch.status);
    if (patch.provider !== undefined) add("provider", patch.provider);
    if (patch.providerId !== undefined) add("provider_id", patch.providerId);
    if (patch.error !== undefined) add("error", patch.error);
    if (patch.nextAttemptAt) add("next_attempt_at", patch.nextAttemptAt);
    if (patch.sentAt) add("sent_at", patch.sentAt);
    params.push(id);
    await pgQuery(
      `update email_messages set ${sets.join(", ")} where id = $${params.length}`,
      params
    );
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) throw new Error("Supabase no configurado");
    const update: Record<string, unknown> = { status: patch.status, updated_at: new Date().toISOString() };
    if (patch.provider !== undefined) update.provider = patch.provider;
    if (patch.providerId !== undefined) update.provider_id = patch.providerId;
    if (patch.error !== undefined) update.error = patch.error;
    if (patch.nextAttemptAt) update.next_attempt_at = patch.nextAttemptAt;
    if (patch.sentAt) update.sent_at = patch.sentAt;
    const { error } = await sb.from("email_messages").update(update).eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }

  const { db } = await import("@/lib/db");
  await db.emailMessage.update({
    where: { id },
    data: {
      status: patch.status,
      ...(patch.provider !== undefined ? { provider: patch.provider } : {}),
      ...(patch.providerId !== undefined ? { providerId: patch.providerId } : {}),
      ...(patch.error !== undefined ? { error: patch.error } : {}),
      ...(patch.nextAttemptAt ? { nextAttemptAt: new Date(patch.nextAttemptAt) } : {}),
      ...(patch.sentAt ? { sentAt: new Date(patch.sentAt) } : {}),
    },
  });
}

export async function findEmailMessageById(id: string): Promise<RowEmailMessage | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgReadEmails("select * from email_messages where id = $1 limit 1", [id]);
    return rows[0] ? pgEmail(rows[0]) : null;
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return null;
    const { data } = await sb.from("email_messages").select("*").eq("id", id).maybeSingle();
    return data ? pgEmail(data as PGEEmail) : null;
  }
  const { db } = await import("@/lib/db");
  const row = await db.emailMessage.findUnique({ where: { id } });
  return row ? prismaEmail(row) : null;
}

export type EmailListFilters = {
  status?: string;
  template?: string;
  category?: string;
  to?: string;
  orderId?: string;
  limit?: number;
  offset?: number;
};

export async function listEmailMessages(filters: EmailListFilters = {}): Promise<RowEmailMessage[]> {
  const limit = Math.min(filters.limit ?? 50, 200);
  const offset = filters.offset ?? 0;

  if (DATA_BACKEND === "postgres") {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (clause: string, val: unknown) => {
      params.push(val);
      where.push(clause.replace("?", `$${params.length}`));
    };
    if (filters.status) add("status = ?", filters.status);
    if (filters.template) add("template = ?", filters.template);
    if (filters.category) add("category = ?", filters.category);
    if (filters.to) add("to_email = ?", filters.to.toLowerCase());
    if (filters.orderId) add("order_id = ?", filters.orderId);
    params.push(limit, offset);
    const rows = await pgReadEmails(
      `select * from email_messages
       ${where.length ? `where ${where.join(" and ")}` : ""}
       order by created_at desc limit $${params.length - 1} offset $${params.length}`,
      params
    );
    return rows.map(pgEmail);
  }

  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return [];
    let q = sb.from("email_messages").select("*").order("created_at", { ascending: false }).range(offset, offset + limit - 1);
    if (filters.status) q = q.eq("status", filters.status);
    if (filters.template) q = q.eq("template", filters.template);
    if (filters.category) q = q.eq("category", filters.category);
    if (filters.to) q = q.eq("to_email", filters.to.toLowerCase());
    if (filters.orderId) q = q.eq("order_id", filters.orderId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return ((data ?? []) as PGEEmail[]).map(pgEmail);
  }

  const { db } = await import("@/lib/db");
  const rows = await db.emailMessage.findMany({
    where: {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.template ? { template: filters.template } : {}),
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.to ? { to: filters.to.toLowerCase() } : {}),
      ...(filters.orderId ? { orderId: filters.orderId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    skip: offset,
  });
  return rows.map(prismaEmail);
}

export type EmailStats = {
  byStatus: Record<string, number>;
  byTemplate: { template: string; sent: number; opens: number; clicks: number }[];
  totals: { sent: number; pending: number; failed: number; opens: number; clicks: number };
};

export async function emailStats(): Promise<EmailStats> {
  if (DATA_BACKEND === "postgres") {
    const statusRows = await pgQuery<{ status: string; n: string }>(
      "select status, count(*)::text n from email_messages group by status"
    );
    const tmplRows = await pgQuery<{ template: string; sent: string; opens: string; clicks: string }>(
      `select template,
              count(*) filter (where status = 'sent')::text sent,
              coalesce(sum(opens),0)::text opens,
              coalesce(sum(clicks),0)::text clicks
         from email_messages group by template order by count(*) desc limit 15`
    );
    return buildStats(statusRows, tmplRows);
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) throw new Error("Supabase no configurado");
    const { data } = await sb
      .from("email_messages")
      .select("status,template,opens,clicks")
      .order("created_at", { ascending: false })
      .limit(2000);
    const rows = (data ?? []) as { status: string; template: string; opens: number; clicks: number }[];
    const statusRows = rows.map((r) => ({ status: r.status, n: "1" }));
    const tmplRows = Object.entries(
      rows.reduce<Record<string, { template: string; sent: number; opens: number; clicks: number }>>(
        (acc, r) => {
          const t = (acc[r.template] ??= { template: r.template, sent: 0, opens: 0, clicks: 0 });
          if (r.status === "sent") t.sent += 1;
          t.opens += r.opens ?? 0;
          t.clicks += r.clicks ?? 0;
          return acc;
        },
        {}
      )
    ).map(([, v]) => ({
      template: v.template,
      sent: String(v.sent),
      opens: String(v.opens),
      clicks: String(v.clicks),
    }));
    return buildStats(statusRows, tmplRows);
  }

  const { db } = await import("@/lib/db");
  const statusRows = await db.emailMessage.groupBy({
    by: ["status"],
    _count: { status: true },
  });
  const tmplRows = await db.emailMessage.groupBy({
    by: ["template"],
    _count: { _all: true },
    _sum: { opens: true, clicks: true },
    where: { status: "sent" },
  });
  return {
    byStatus: Object.fromEntries(statusRows.map((r) => [r.status, r._count.status])),
    byTemplate: tmplRows
      .map((r) => ({
        template: r.template,
        sent: r._count._all,
        opens: r._sum.opens ?? 0,
        clicks: r._sum.clicks ?? 0,
      }))
      .sort((a, b) => b.sent - a.sent)
      .slice(0, 15),
    totals: {
      sent: statusRows.find((r) => r.status === "sent")?._count.status ?? 0,
      pending: statusRows.find((r) => r.status === "pending")?._count.status ?? 0,
      failed: statusRows.find((r) => r.status === "failed")?._count.status ?? 0,
      opens: 0,
      clicks: 0,
    },
  };
}

function buildStats(
  statusRows: { status: string; n: string }[],
  tmplRows: { template: string; sent: string; opens: string; clicks: string }[]
): EmailStats {
  const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.n)]));
  const byTemplate = tmplRows.map((r) => ({
    template: r.template,
    sent: Number(r.sent),
    opens: Number(r.opens),
    clicks: Number(r.clicks),
  }));
  const opens = byTemplate.reduce((a, t) => a + t.opens, 0);
  const clicks = byTemplate.reduce((a, t) => a + t.clicks, 0);
  return {
    byStatus,
    byTemplate,
    totals: {
      sent: byStatus.sent ?? 0,
      pending: byStatus.pending ?? 0,
      failed: byStatus.failed ?? 0,
      opens,
      clicks,
    },
  };
}

/* =====================================================================
 * EMAIL_EVENTS (tracking)
 * ===================================================================== */

export async function recordEmailEvent(
  messageId: string,
  type: "open" | "click" | "unsubscribe",
  url: string | null,
  userAgent: string,
  ip: string | null
): Promise<void> {
  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into email_events (message_id, type, url, user_agent, ip)
       values ($1, $2, $3, $4, $5)`,
      [messageId, type, url, userAgent.slice(0, 250), ip]
    );
    return;
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return;
    await sb.from("email_events").insert({
      message_id: messageId,
      type,
      url,
      user_agent: userAgent.slice(0, 250),
      ip,
    });
    return;
  }
  const { db } = await import("@/lib/db");
  await db.emailEvent.create({
    data: { messageId, type, url, userAgent: userAgent.slice(0, 250), ip },
  });
}

/** Incrementa contador (opens/clicks) y fecha del último evento. */
export async function bumpEmailMetric(
  id: string,
  metric: "opens" | "clicks"
): Promise<void> {
  const now = new Date().toISOString();
  if (DATA_BACKEND === "postgres") {
    if (metric === "opens") {
      await pgQuery(
        `update email_messages set opens = opens + 1, last_open_at = $2, updated_at = now() where id = $1`,
        [id, now]
      );
    } else {
      await pgQuery(
        `update email_messages set clicks = clicks + 1, last_click_at = $2, updated_at = now() where id = $1`,
        [id, now]
      );
    }
    return;
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return;
    const { data } = await sb.from("email_messages").select("opens,clicks").eq("id", id).maybeSingle();
    if (!data) return;
    const cur = data as unknown as { opens: number; clicks: number };
    const patch =
      metric === "opens"
        ? { opens: (cur.opens ?? 0) + 1, last_open_at: now, updated_at: now }
        : { clicks: (cur.clicks ?? 0) + 1, last_click_at: now, updated_at: now };
    await sb.from("email_messages").update(patch).eq("id", id);
    return;
  }
  const { db } = await import("@/lib/db");
  await db.emailMessage.update({
    where: { id },
    data:
      metric === "opens"
        ? { opens: { increment: 1 }, lastOpenAt: new Date() }
        : { clicks: { increment: 1 }, lastClickAt: new Date() },
  });
}

export async function listEmailEvents(
  messageId: string,
  limit = 50
): Promise<RowEmailEvent[]> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGEEmail>(
      `select * from email_events where message_id = $1 order by created_at desc limit $2`,
      [messageId, limit]
    );
    return rows.map(pgEmailEvent);
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return [];
    const { data } = await sb
      .from("email_events")
      .select("*")
      .eq("message_id", messageId)
      .order("created_at", { ascending: false })
      .limit(limit);
    return ((data ?? []) as PGEEmail[]).map(pgEmailEvent);
  }
  const { db } = await import("@/lib/db");
  const rows = await db.emailEvent.findMany({
    where: { messageId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map((r) => ({
    id: r.id,
    messageId: r.messageId,
    type: r.type,
    url: r.url,
    userAgent: r.userAgent,
    ip: r.ip,
    createdAt: r.createdAt.toISOString(),
  }));
}

function pgEmailEvent(r: PGEEmail): RowEmailEvent {
  return {
    id: String(r.id),
    messageId: String(r.message_id),
    type: String(r.type),
    url: (r.url as string) ?? null,
    userAgent: String(r.user_agent ?? ""),
    ip: (r.ip as string) ?? null,
    createdAt: new Date(r.created_at as string).toISOString(),
  };
}

/* =====================================================================
 * PASSWORD_RESET_TOKENS
 * ===================================================================== */

export async function insertPasswordResetToken(
  userId: string,
  tokenHash: string,
  ttlMinutes: number
): Promise<void> {
  const expires = new Date(Date.now() + ttlMinutes * 60_000);
  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into password_reset_tokens (token_hash, user_id, expires_at) values ($1, $2, $3)`,
      [tokenHash, userId, expires.toISOString()]
    );
    return;
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) throw new Error("Supabase no configurado");
    const { error } = await sb.from("password_reset_tokens").insert({
      token_hash: tokenHash,
      user_id: userId,
      expires_at: expires.toISOString(),
    });
    if (error) throw new Error(error.message);
    return;
  }
  const { db } = await import("@/lib/db");
  await db.passwordResetToken.create({
    data: { tokenHash, userId, expiresAt: expires },
  });
}

/** Consume un token (un solo uso): devuelve userId si es válido. */
export async function consumePasswordResetToken(
  tokenHash: string
): Promise<string | null> {
  const now = new Date();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ user_id: string }>(
      `update password_reset_tokens set used_at = now()
       where token_hash = $1 and used_at is null and expires_at > now()
       returning user_id`,
      [tokenHash]
    );
    return rows[0]?.user_id ?? null;
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return null;
    const { data } = await sb
      .from("password_reset_tokens")
      .select("id,user_id,expires_at,used_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();
    const row = data as { id: string; user_id: string; expires_at: string; used_at: string | null } | null;
    if (!row || row.used_at || new Date(row.expires_at) <= now) return null;
    await sb.from("password_reset_tokens").update({ used_at: now.toISOString() }).eq("id", row.id);
    return row.user_id;
  }

  const { db } = await import("@/lib/db");
  const row = await db.passwordResetToken.findUnique({ where: { tokenHash } });
  if (!row || row.usedAt || row.expiresAt <= now) return null;
  await db.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: now } });
  return row.userId;
}

/* =====================================================================
 * CART_PINGS (carrito abandonado)
 * ===================================================================== */

export type CartPingInput = {
  sid: string;
  email?: string | null;
  userName?: string | null;
  items: string; // JSON
  itemsCount: number;
  total: number;
};

export async function upsertCartPing(input: CartPingInput): Promise<void> {
  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into cart_pings (sid, email, user_name, items, items_count, total, updated_at)
       values ($1, $2, $3, $4::jsonb, $5, $6, now())
       on conflict (sid) do update
         set email = $2, user_name = $3, items = $4::jsonb,
             items_count = $5, total = $6, converted_at = null, updated_at = now()`,
      [input.sid, input.email ?? null, input.userName ?? null, input.items, input.itemsCount, input.total]
    );
    return;
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return;
    const patch = {
      email: input.email ?? null,
      user_name: input.userName ?? null,
      items: JSON.parse(input.items) as object,
      items_count: input.itemsCount,
      total: input.total,
      converted_at: null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb.from("cart_pings").upsert(
      { sid: input.sid, ...patch },
      { onConflict: "sid" }
    );
    if (error) throw new Error(error.message);
    return;
  }
  const { db } = await import("@/lib/db");
  await db.cartPing.upsert({
    where: { sid: input.sid },
    update: {
      email: input.email ?? null,
      userName: input.userName ?? null,
      items: input.items,
      itemsCount: input.itemsCount,
      total: input.total,
      convertedAt: null,
    },
    create: {
      sid: input.sid,
      email: input.email ?? null,
      userName: input.userName ?? null,
      items: input.items,
      itemsCount: input.itemsCount,
      total: input.total,
    },
  });
}

/** Marca el carrito como convertido (checkout) o vaciado → no se envía. */
export async function convertCartPing(sid: string): Promise<void> {
  const now = new Date().toISOString();
  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `update cart_pings set converted_at = now(), updated_at = now() where sid = $1`,
      [sid]
    );
    return;
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return;
    await sb.from("cart_pings").update({ converted_at: now, updated_at: now }).eq("sid", sid);
    return;
  }
  const { db } = await import("@/lib/db");
  await db.cartPing.updateMany({ where: { sid }, data: { convertedAt: new Date() } });
}

/** Pings con carrito abandonado > staleMs, con email y sin dedup reciente. */
export async function listAbandonedCarts(
  staleMs: number,
  dedupMs = 24 * 60 * 60 * 1000
): Promise<{ sid: string; email: string; userName: string | null; items: string; itemsCount: number; total: number }[]> {
  const staleBefore = new Date(Date.now() - staleMs).toISOString();
  const dedupBefore = new Date(Date.now() - dedupMs).toISOString();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<Record<string, unknown>>(
      `select sid, email, user_name, items::text items, items_count, total
         from cart_pings
        where email is not null and converted_at is null
          and updated_at <= $1
          and (last_email_at is null or last_email_at <= $2)
        limit 20`,
      [staleBefore, dedupBefore]
    );
    return rows.map((r) => ({
      sid: String(r.sid),
      email: String(r.email),
      userName: (r.user_name as string) ?? null,
      items: (r.items as string) ?? "[]",
      itemsCount: Number(r.items_count ?? 0),
      total: Number(r.total ?? 0),
    }));
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return [];
    const { data } = await sb
      .from("cart_pings")
      .select("*")
      .not("email", "is", null)
      .is("converted_at", null)
      .lte("updated_at", staleBefore)
      .or(`last_email_at.is.null,last_email_at.lte.${dedupBefore}`)
      .limit(20);
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      sid: String(r.sid),
      email: String(r.email),
      userName: (r.user_name as string) ?? null,
      items: typeof r.items === "string" ? r.items : JSON.stringify(r.items ?? []),
      itemsCount: Number(r.items_count ?? 0),
      total: Number(r.total ?? 0),
    }));
  }

  const { db } = await import("@/lib/db");
  const rows = await db.cartPing.findMany({
    where: {
      email: { not: null },
      convertedAt: null,
      updatedAt: { lte: new Date(staleBefore) },
      OR: [{ lastEmailAt: null }, { lastEmailAt: { lte: new Date(dedupBefore) } }],
    },
    take: 20,
  });
  return rows.map((r) => ({
    sid: r.sid,
    email: r.email ?? "",
    userName: r.userName,
    items: r.items,
    itemsCount: r.itemsCount,
    total: r.total,
  }));
}

/** Anota que ya se envió el email de carrito abandonado (dedup 24 h). */
export async function markCartEmailSent(sid: string): Promise<void> {
  const now = new Date().toISOString();
  if (DATA_BACKEND === "postgres") {
    await pgQuery(`update cart_pings set last_email_at = now(), updated_at = now() where sid = $1`, [sid]);
    return;
  }
  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return;
    await sb.from("cart_pings").update({ last_email_at: now, updated_at: now }).eq("sid", sid);
    return;
  }
  const { db } = await import("@/lib/db");
  await db.cartPing.update({ where: { sid }, data: { lastEmailAt: new Date() } });
}
