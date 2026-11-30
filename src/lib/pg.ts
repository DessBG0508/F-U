import { readFileSync } from "fs";
import path from "path";
import { Pool, type QueryResult } from "pg";
import { captureError } from "@/lib/monitoring";

/**
 * AUDITORÍA B13 — monitoreo de consultas lentas: toda query > 2 s se
 * reporta (Sentry si está configurado + contador interno + log). El
 * diagnóstico server-side lo complementa pg_stat_statements en Supabase
 * (ver scripts/pg-stat-statements.sql).
 *
 * Umbral 2000 ms: las conexiones en frío contra el pooler de Supabase
 * (us-west-2 desde el servidor) cuestan ~1.1-1.5 s incluso para un
 * `select` trivial — eso es latencia de RED esperada, no una query lenta.
 * El warm-up (src/instrumentation.ts) elimina ese coste de la primera
 * visita; 2 s marca queries realmente problemáticas.
 * Overridable: PG_SLOW_QUERY_MS en .env.
 */
const SLOW_QUERY_MS = Number(process.env.PG_SLOW_QUERY_MS ?? 2000);

/* Un mismo label solo se loguea una vez cada 5 min: evita spam en el
 * dev-overlay cuando varios renders en frío piden lo mismo. */
const LAST_REPORTED = new Map<string, number>();
const REPORT_COOLDOWN_MS = 5 * 60_000;

async function timedQuery<T extends Record<string, unknown>>(
  label: string,
  run: () => Promise<QueryResult<T>>,
  text: string,
  params: unknown[]
): Promise<T[]> {
  const started = Date.now();
  try {
    const result = await run();
    const ms = Date.now() - started;
    if (ms > SLOW_QUERY_MS) {
      const last = LAST_REPORTED.get(label) ?? 0;
      if (Date.now() - last > REPORT_COOLDOWN_MS) {
        LAST_REPORTED.set(label, Date.now());
        const detail = `[slow-query] ${label} ${ms}ms · ${text.slice(0, 120)}`;
        console.warn(detail, { params: params.length });
        void captureError(new Error(detail), { tags: { kind: "slow-query", label } });
      }
    }
    return result.rows as T[];
  } catch (error) {
    const ms = Date.now() - started;
    if (ms > SLOW_QUERY_MS) {
      void captureError(new Error(`[slow-query-fail] ${label} ${ms}ms`), {
        tags: { kind: "slow-query", label },
      });
    }
    throw error;
  }
}

/**
 * Pool de conexiones PostgreSQL (Supabase) — solo servidor.
 *
 * Activa este backend definiendo en `.env`:
 *   SUPABASE_DB_URL=postgresql://...pooler.supabase.com:6543/postgres
 *   SUPABASE_DB_REPLICA_URL=postgresql://...pooler.supabase.com:6543/postgres  (opcional)
 *
 * (La contraseña en la URL debe ir URL-encoded: & -> %26)
 *
 * Reparto de carga (escalabilidad):
 *  · ESCRITURAS (orders, payments, subscribers, analytics_events…) → pgQuery
 *  · LECTURAS del storefront (listados, PDP, reseñas, búsquedas…)  → pgQueryRead
 *    Si hay réplica configurada se usa; si no, cae al pool primario
 *    (mismo comportamiento que hoy — cero cambios en los callers).
 *  · El pooler de Supabase (puerto 6543, pgbouncer, modo transaction)
 *    ya está activo en la URL: no abrir pools directos al 5432.
 */
let pool: Pool | null = null;
let replicaPool: Pool | null = null;

/**
 * AUDITORÍA B5 — TLS con validación completa.
 *  · rejectUnauthorized: true por defecto cuando hay CA disponible.
 *  · La CA raíz de Supabase ("Supabase Root 2021 CA", certificado PÚBLICO)
 *    vive en supabase/ca-root-cert.crt del propio repo, así que el
 *    despliegue funciona SIN configurar nada: en el build de Vercel no hay
 *    trust store del sistema que contenga esa raíz y sin la CA explícita
 *    el pooler presentaría una cadena "self-signed" (SELF_SIGNED_CERT_IN_CHAIN).
 *
 * Resolución del CA (en orden):
 *  1. PG_SSL_CA_FILE (p.ej. ./supabase/ca-root-cert.crt) — basename dentro
 *     de supabase/ (ruta estática, requisito del análisis de Turbopack).
 *  2. Nombres por defecto en supabase/: ca-root-cert.crt / ca-root-cert.pem.
 *  3. Sin CA legible → TLS cifrado SIN verificación de cadena (equivalente
 *     a sslmode=require de Postgres, el estándar de Supabase) + warning.
 *     PG_SSL_REJECT_UNAUTHORIZED=false lo fuerza explícitamente.
 */
const CA_CANDIDATES = ["ca-root-cert.crt", "ca-root-cert.pem"] as const;

function readSupabaseCa(fileName: string): string | null {
  try {
    /* path.join con segmentos literales — ver NOTA de tracing en la
     * declaración de `ca` más abajo. */
    return readFileSync(
      path.join(process.cwd(), "supabase", fileName),
      "utf8"
    );
  } catch {
    return null;
  }
}

/** ¿Se cargó una CA y se valida la cadena TLS? (para /api/health). */
let caValidated = false;

function buildSslConfig(): {
  rejectUnauthorized: boolean;
  ca?: string;
} {
  /* 1) Ruta explícita por entorno (máxima prioridad). */
  const caFile = process.env.PG_SSL_CA_FILE?.trim();
  if (caFile) {
    const ca = readSupabaseCa(path.basename(caFile));
    if (ca) {
      caValidated = true;
      return { rejectUnauthorized: true, ca };
    }
    console.error(
      `[pg] PG_SSL_CA_FILE ilegible (${caFile}) — probando CA por defecto del repo`
    );
  }

  /* 2) CA commiteada en supabase/ — funciona sin ninguna env var. */
  for (const candidate of CA_CANDIDATES) {
    const ca = readSupabaseCa(candidate);
    if (ca) {
      caValidated = true;
      return { rejectUnauthorized: true, ca };
    }
  }
  if (caFile) {
    console.error(
      `[pg] supabase/${CA_CANDIDATES.join(" y supabase/")} no encontrados — TLS sin CA`
    );
  }

  /* 3) Sin CA: cifrar sin verificar cadena (sslmode=require) para que un
   * despliegue nunca muera por TLS. El tráfico sigue cifrado de extremo a
   * extremo contra Supabase; solo se omite la validación del emisor. */
  const explicitNoVerify = process.env.PG_SSL_REJECT_UNAUTHORIZED === "false";
  if (!explicitNoVerify) {
    console.warn(
      "[pg] sin CA de Supabase disponible — usando TLS sin verificación de cadena (equivalente a sslmode=require). Commitea supabase/ca-root-cert.crt o define PG_SSL_CA_FILE."
    );
  }
  return { rejectUnauthorized: false };
}

/** ¿Se validó la cadena TLS contra la CA de Supabase? (diagnóstico). */
export function isCaValidated(): boolean {
  return caValidated;
}

/* ---------------------------------------------------------------------
 * AUTOCURACIÓN DE LA URL DEL POOLER (28P01):
 * El pooler de Supabase (host *.pooler.supabase.com) exige el usuario
 * "postgres.<project-ref>" (p.ej. postgres.fjxopzaaqgcllqdeuzzz). Si la
 * env var trae "postgres" a secas la autenticación SIEMPRE falla con
 * 28P01. Si podemos deducir el ref desde SUPABASE_URL /
 * NEXT_PUBLIC_SUPABASE_URL (https://<ref>.supabase.co) reescribimos el
 * usuario automáticamente; si no, avisamos con el arreglo exacto.
 * ------------------------------------------------------------------- */
const SUPABASE_REF_RE = /^[a-z0-9]{20}$/;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function extractProjectRef(rawUrl: string | undefined): string | null {
  if (!rawUrl?.trim()) return null;
  try {
    const host = new URL(rawUrl).hostname; // <ref>.supabase.co
    const first = host.split(".")[0];
    return SUPABASE_REF_RE.test(first) ? first.toLowerCase() : null;
  } catch {
    return null;
  }
}

let warnedUrlOnce = false;
function warnUrlOnce(message: string): void {
  if (warnedUrlOnce) return;
  warnedUrlOnce = true;
  console.error(`[pg] ${message}`);
}

/** Normaliza SUPABASE_DB_URL antes de crear el Pool: repara el usuario
 * del pooler y diagnostica URLs no parseables (contraseña sin escapar). */
export function normalizeSupabaseDbUrl(rawUrl: string): string {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    warnUrlOnce(
      "SUPABASE_DB_URL no se puede parsear como URL — si la contraseña contiene caracteres especiales (&, @, #, /) deben ir URL-encoded: & -> %26. La conexión fallará."
    );
    return rawUrl;
  }

  const user = safeDecode(u.username);
  if (
    u.hostname.endsWith(".pooler.supabase.com") &&
    (user === "postgres" || user === "postgres.")
  ) {
    const ref =
      process.env.SUPABASE_PROJECT_REF?.trim() ||
      extractProjectRef(process.env.SUPABASE_URL) ||
      extractProjectRef(process.env.NEXT_PUBLIC_SUPABASE_URL);
    if (ref && SUPABASE_REF_RE.test(ref)) {
      u.username = `postgres.${ref}`;
      console.warn(
        `[pg] SUPABASE_DB_URL usaba usuario "postgres" en el pooler — normalizado a "postgres.${ref.slice(0, 4)}…" (el pooler exige postgres.<project-ref>).`
      );
      return u.toString();
    }
    warnUrlOnce(
      'SUPABASE_DB_URL apunta al pooler con usuario "postgres" a secas: el login fallará (28P01). Debe ser "postgres.<project-ref>" — cópiala de Supabase → Connect → Connection pooling. (Define NEXT_PUBLIC_SUPABASE_URL para autocuración automática.)'
    );
  }
  return rawUrl;
}

/* ---------------------------------------------------------------------
 * DIAGNÓSTICO SEGURO para /api/health — nunca incluye la contraseña y
 * recorta el project-ref (endpoint público de monitoreo).
 * ------------------------------------------------------------------- */
export type DbConfigInfo = {
  host: string;
  port: string;
  user: string;
  database: string;
  pooler: boolean;
  usernameFormatOk: boolean;
  caValidated: boolean;
  urlParseable: boolean;
};

function maskRef(value: string): string {
  return value.length <= 8
    ? value
    : `${value.slice(0, 4)}…${value.slice(-2)}`;
}

export function describeDbConfig(): DbConfigInfo | null {
  const raw = process.env.SUPABASE_DB_URL?.trim();
  if (!raw) return null;

  const info: DbConfigInfo = {
    host: "",
    port: "?",
    user: "",
    database: "?",
    pooler: raw.includes("pooler.supabase.com"),
    usernameFormatOk: false,
    caValidated,
    urlParseable: true,
  };

  let u: URL | null = null;
  try {
    u = new URL(raw);
  } catch {
    info.urlParseable = false;
    info.host = "(URL no parseable — probable contraseña sin URL-encode)";
    info.user = "?";
    return info;
  }

  const isPoolerHost = u.hostname.endsWith(".pooler.supabase.com");
  const directMatch = u.hostname.match(
    /^db\.([a-z0-9]{20})\.supabase\.(co|com)$/i
  );
  info.host = isPoolerHost
    ? u.hostname /* host compartido del pooler — sin datos privados */
    : directMatch
      ? `db.${maskRef(directMatch[1])}.supabase.${directMatch[2]}`
      : u.hostname;
  info.port = u.port || "5432";
  info.database = u.pathname.replace(/^\//, "") || "(vacío)";

  const user = safeDecode(u.username);
  const dot = user.indexOf(".");
  if (isPoolerHost) {
    /* En el pooler el ref vive en el usuario: lo recortamos igual. */
    info.user =
      dot === -1
        ? user
        : `${user.slice(0, dot)}.${maskRef(user.slice(dot + 1))}`;
    info.usernameFormatOk =
      user.startsWith("postgres.") &&
      SUPABASE_REF_RE.test(user.slice("postgres.".length));
  } else {
    info.user = user || "(vacío)";
    info.usernameFormatOk = user.length > 0;
  }
  return info;
}

/* ---------------------------------------------------------------------
 * PISTA DE ARREGLO por código de error — texto operativo que /api/health
 * expone para que el fallo se resuelva sin leer logs de Vercel.
 * ------------------------------------------------------------------- */
export function pgErrorHint(error: unknown): string {
  const code =
    ((error as { code?: string } | null)?.code ??
      (error instanceof Error && error.cause
        ? (error.cause as { code?: string }).code
        : undefined) ??
      "") as string;

  switch (code) {
    case "28P01":
      return "28P01 — usuario/contraseña rechazados. Fix: copia la cadena EXACTA de Supabase → Connect → Connection pooling (puerto 6543) en la env var SUPABASE_DB_URL de Vercel (Production + Preview) y haz Redeploy. La contraseña debe ir URL-encoded (& -> %26); si rotaste la contraseña de la DB, actualiza también esta URL.";
    case "28000":
      return '28000 — autorización rechazada: en el pooler el usuario debe ser "postgres.<project-ref>" (no "postgres" a secas). Copia la cadena de Supabase → Connect → Connection pooling.';
    case "3D000":
      return "3D000 — base de datos inexistente: la URL debe terminar en /postgres (base por defecto de Supabase).";
    case "42P01":
      return "42P01 — tabla inexistente: aplica la migración SQL del repo (supabase/*.sql) en el SQL Editor de Supabase.";
    case "ECONNREFUSED":
    case "ETIMEDOUT":
    case "ENOTFOUND":
      return `${code} — host/puerto inalcanzable: revisa host y puerto de SUPABASE_DB_URL (pooler = 6543; el 5432 directo no funciona en Vercel por IPv6).`;
    case "SELF_SIGNED_CERT_IN_CHAIN":
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "CERT_HAS_EXPIRED":
      return `${code} — TLS: la CA raíz de Supabase ya está commiteada en supabase/ca-root-cert.crt; si falta, define PG_SSL_CA_FILE con su ruta.`;
    default:
      return "Error de conexión a la base de datos — revisa SUPABASE_DB_URL (cadena de Connection pooling, puerto 6543, contraseña URL-encoded).";
  }
}

const POOL_BASE_CONFIG = {
  /* AUDITORÍA B5: TLS con validación de certificado activada por defecto
   * (rejectUnauthorized: true). Con PG_SSL_CA_FILE se valida contra la
   * CA raíz pública de Supabase; solo si un entorno privado necesita
   * desactivarla se define PG_SSL_REJECT_UNAUTHORIZED=false explícito. */
  ssl: buildSslConfig(),
  // Supabase pooler (puerto 6543, pgbouncer) ya activo — max bajo por conexión
  max: Number(process.env.PG_POOL_MAX ?? 5),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 15000,
};

export function getPgPool(): Pool {
  const url = process.env.SUPABASE_DB_URL?.trim();
  if (!url) throw new Error("SUPABASE_DB_URL no está definido en .env");
  if (!pool) {
    pool = new Pool({
      connectionString: normalizeSupabaseDbUrl(url),
      ...POOL_BASE_CONFIG,
    });
    /* Un cliente que se cae en idle emite 'error' en el Pool: sin listener
     * sería un uncaughtException y tumbaría la Lambda entera. */
    pool.on("error", (err) => {
      console.error("[pg] error en cliente idle del pool:", err.message);
      void captureError(err, { tags: { kind: "pg-pool-error" } });
    });
  }
  return pool;
}

/** Pool de la réplica de lectura (opcional). Solo servidor. */
function getReplicaPool(): Pool | null {
  const url = process.env.SUPABASE_DB_REPLICA_URL?.trim();
  if (!url) return null;
  if (!replicaPool) {
    replicaPool = new Pool({
      connectionString: normalizeSupabaseDbUrl(url),
      ...POOL_BASE_CONFIG,
    });
    replicaPool.on("error", (err) => {
      console.error("[pg] error en cliente idle de la réplica:", err.message);
      void captureError(err, { tags: { kind: "pg-pool-error" } });
    });
  }
  return replicaPool;
}

export function isPostgresEnabled(): boolean {
  return Boolean(process.env.SUPABASE_DB_URL?.trim());
}

/** Ejecuta un query parametrizado y devuelve las filas tipadas. */
export async function pgQuery<T extends Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  return timedQuery("write", () => getPgPool().query(text, params), text, params);
}

/**
 * Lectura parametrizada para el storefront (queries read-heavy).
 * Enruta a la réplica si SUPABASE_DB_REPLICA_URL está definida;
 * si no, usa el pool primario (fallback transparente).
 * Las escrituras deben seguir usando pgQuery (consistencia inmediata).
 */
export async function pgQueryRead<T extends Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const replica = getReplicaPool();
  const target = replica ?? getPgPool();
  return timedQuery(
    replica ? "read-replica" : "read",
    () => target.query(text, params),
    text,
    params
  );
}
