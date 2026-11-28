"use client";

/**
 * Pestaña admin — Banners programados (CMS).
 *
 * CRUD de banners (hero / medio / lateral) con ventanas de fechas:
 * chips de estado calculados en vivo (activo / programado / expirado /
 * pausado) y un calendario mensual con puntos por día y pistas (tracks)
 * que muestran cuántos días cubre cada banner dentro del mes visible.
 *
 * El panel registra esta pestaña como "banners" con
 * `<AdminBannersTab canUpdate={can("settings", "update")} />`.
 */

import { CalendarDays, ChevronLeft, ChevronRight, Edit3, ImageOff, ImagePlus, Loader2, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import type { BannerPublic } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { Field, ImageField, SaveButton, SelectField, ToggleField } from "./admin-fields";

/* ---------- Tipos ---------- */

/** Fila completa que regresa GET /api/admin/banners (incluye programados y expirados). */
export type BannerRow = BannerPublic & {
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type StatusKey = "activo" | "programado" | "expirado" | "pausado";

type BannerDraft = {
  position: BannerPublic["position"];
  imageUrl: string;
  linkUrl: string;
  alt: string;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  sortOrder: number;
};

/* ---------- Constantes de presentación ---------- */

const CARD =
  "rounded-[1.75rem] border border-ink/8 bg-white/85 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.3)] backdrop-blur";

const POSITION_LABEL: Record<BannerPublic["position"], string> = {
  hero: "Hero",
  medium: "Medio",
  side: "Lateral",
};

/** Chip de posición (texto fijo en mayúsculas). */
const POSITION_CHIP: Record<BannerPublic["position"], string> = {
  hero: "HERO",
  medium: "MEDIO",
  side: "LATERAL",
};

/*
 * Colores del calendario — elegidos por legibilidad sobre el canvas perla:
 * · Puntos (sobre blanco): se usan tonos profundos.
 *   hero → gold-deep (#8b6f47, indicado en la spec).
 *   medium → blush (#e8c5c0) es demasiado claro sobre blanco; se usa un
 *   tono rosa profundo de la misma familia: #b9776c.
 *   side → ocean-soft (#67e8f9) es demasiado claro; se usa ocean-bright
 *   (#2563eb).
 * · Barras (llevan texto-ink encima a 10px): se usan los tonos suaves al
 *   80% de opacidad para que el texto oscuro sea legible — gold (#b89968),
 *   blush (#e8c5c0) y ocean-soft (#67e8f9).
 */
const POSITION_DOT: Record<BannerPublic["position"], string> = {
  hero: "bg-gold-deep",
  medium: "bg-[#b9776c]",
  side: "bg-ocean-bright",
};

const POSITION_BAR: Record<BannerPublic["position"], string> = {
  hero: "bg-gold/80",
  medium: "bg-blush/80",
  side: "bg-ocean-soft/80",
};

const STATUS_META: Record<StatusKey, { label: string; className: string }> = {
  activo: {
    label: "Activo ahora",
    className: "border-gold/45 bg-gold-soft/40 text-gold-deep",
  },
  programado: {
    label: "Programado",
    className: "border-ocean/25 bg-ocean-soft/30 text-ocean",
  },
  expirado: {
    label: "Expirado",
    className: "border-ink/15 bg-ink/5 text-ink/50",
  },
  pausado: {
    label: "Pausado",
    className: "border-destructive/25 bg-destructive/10 text-destructive",
  },
};

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

const fmtFull = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });
const fmtDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium" });
const fmtMonth = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric" });

/* ---------- Helpers de fechas ---------- */

/** Convierte ISO a valor de input datetime-local (YYYY-MM-DDTHH:mm, hora local). */
function isoToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Convierte el valor del input datetime-local a ISO; vacío → null. */
function localInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Parseo tolerante de ISO: los strings solo-fecha (YYYY-MM-DD) se
 * interpretan en hora local para no correrse un día por zona horaria.
 */
function parseIsoSafe(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Días transcurridos entre dos fechas usando medianoche UTC (immune a DST). */
function dayIndexOf(d: Date, base: Date): number {
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(base.getFullYear(), base.getMonth(), base.getDate());
  return Math.round((a - b) / 86_400_000);
}

/** Estado del banner calculado en vivo (Date.now). */
function statusOf(b: BannerRow, nowMs: number): StatusKey {
  if (!b.isActive) return "pausado";
  const s = b.startDate ? parseIsoSafe(b.startDate)?.getTime() ?? null : null;
  const e = b.endDate ? parseIsoSafe(b.endDate)?.getTime() ?? null : null;
  if (s !== null && s > nowMs) return "programado";
  if (e !== null && e < nowMs) return "expirado";
  return "activo";
}

/** Formatea un ISO: con hora → "24 nov 2026, 00:00"; solo fecha → "1 dic 2026". */
function formatIsoDate(iso: string | null): string {
  if (!iso) return "";
  const d = parseIsoSafe(iso);
  if (!d) return "—";
  return /T\d{2}:\d{2}/.test(iso) ? fmtFull.format(d) : fmtDate.format(d);
}

/** Línea de fechas de la tarjeta: "inicio → fin" o "siempre activo". */
function datesLine(b: BannerRow): string {
  if (!b.startDate && !b.endDate) return "Sin fechas · siempre activo";
  return `${formatIsoDate(b.startDate) || "—"} → ${formatIsoDate(b.endDate) || "—"}`;
}

/** ¿El banner (publicado) cubre el día [dayStart, dayEnd)? */
function coversDay(
  b: BannerRow,
  dayStartMs: number,
  dayEndMs: number
): boolean {
  if (!b.isActive) return false;
  const s = b.startDate ? parseIsoSafe(b.startDate)?.getTime() ?? null : null;
  const e = b.endDate ? parseIsoSafe(b.endDate)?.getTime() ?? null : null;
  if (s !== null && s >= dayEndMs) return false;
  if (e !== null && e < dayStartMs) return false;
  return true;
}

/* ---------- Piezas pequeñas ---------- */

function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
        className
      )}
    >
      {children}
    </span>
  );
}

function EditorCard({
  kicker,
  title,
  onClose,
  children,
}: {
  kicker?: string;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(CARD, "relative p-5")}>
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar editor"
        className="focusable absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full border border-ink/12 bg-white text-ink/50 transition-colors hover:border-destructive/50 hover:text-destructive"
      >
        <X className="h-4 w-4" />
      </button>
      {kicker && <p className="kicker text-[9px] text-muted-foreground">{kicker}</p>}
      <h3 className="font-serif text-lg font-semibold text-ink">{title}</h3>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

/* ---------- Editor de banner (alta / edición) ---------- */

function BannerEditor({
  banner,
  onCancel,
  onSaved,
}: {
  banner: BannerRow | null;
  onCancel: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const isNew = banner === null;
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<BannerDraft>(() =>
    banner
      ? {
          position: banner.position,
          imageUrl: banner.imageUrl,
          linkUrl: banner.linkUrl,
          alt: banner.alt,
          startDate: banner.startDate,
          endDate: banner.endDate,
          isActive: banner.isActive,
          sortOrder: banner.sortOrder,
        }
      : {
          position: "hero",
          imageUrl: "",
          linkUrl: "",
          alt: "",
          startDate: null,
          endDate: null,
          isActive: true,
          sortOrder: 0,
        }
  );

  const save = async () => {
    if (!draft.imageUrl.trim()) {
      toast.error("Agrega la imagen del banner");
      return;
    }
    if (
      draft.startDate &&
      draft.endDate &&
      new Date(draft.endDate).getTime() <= new Date(draft.startDate).getTime()
    ) {
      toast.error("La fecha de fin debe ser posterior al inicio");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        position: draft.position,
        imageUrl: draft.imageUrl.trim(),
        linkUrl: draft.linkUrl.trim(),
        alt: draft.alt.trim(),
        startDate: draft.startDate,
        endDate: draft.endDate,
        isActive: draft.isActive,
        sortOrder: draft.sortOrder,
      };
      const res = await apiFetch("/api/admin/banners", {
        method: isNew ? "POST" : "PUT",
        body: isNew ? payload : { id: banner.id, ...payload },
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "No se pudo guardar");
      toast.success(isNew ? "Banner programado" : "Banner actualizado");
      await onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <EditorCard
      kicker="CMS · banners"
      title={isNew ? "Nuevo banner" : "Editar banner"}
      onClose={onCancel}
    >
      <SelectField
        label="Posición"
        value={draft.position}
        onChange={(v) => setDraft((d) => ({ ...d, position: v as BannerPublic["position"] }))}
        options={[
          { value: "hero", label: "Hero (carrusel de portada)" },
          { value: "medium", label: "Medio (sección del inicio)" },
          { value: "side", label: "Lateral (tarjetas)" },
        ]}
      />

      <ImageField
        label="Imagen"
        value={draft.imageUrl}
        onChange={(url) => setDraft((d) => ({ ...d, imageUrl: url }))}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Enlace"
          value={draft.linkUrl}
          onChange={(v) => setDraft((d) => ({ ...d, linkUrl: v }))}
          placeholder="https://… (opcional)"
        />
        <Field
          label="Texto alternativo"
          value={draft.alt}
          onChange={(v) => setDraft((d) => ({ ...d, alt: v }))}
          placeholder="Descripción para lectores de pantalla"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Inicio"
          type="datetime-local"
          value={isoToLocalInput(draft.startDate)}
          onChange={(v) => setDraft((d) => ({ ...d, startDate: localInputToIso(v) }))}
        />
        <Field
          label="Fin"
          type="datetime-local"
          value={isoToLocalInput(draft.endDate)}
          onChange={(v) => setDraft((d) => ({ ...d, endDate: localInputToIso(v) }))}
        />
      </div>
      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
        <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-deep" />
        Deja las fechas vacías para publicación indefinida. La activación es
        automática: el banner se publica solo al llegar la fecha de inicio.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <ToggleField
          label="Activo"
          hint="Los banners pausados no se muestran en el sitio"
          checked={draft.isActive}
          onChange={(v) => setDraft((d) => ({ ...d, isActive: v }))}
        />
        <Field
          label="Orden de aparición"
          type="number"
          value={String(draft.sortOrder)}
          onChange={(v) => setDraft((d) => ({ ...d, sortOrder: Number(v) || 0 }))}
        />
      </div>

      <div className="flex items-center justify-end pt-1">
        <SaveButton
          onClick={() => void save()}
          saving={saving}
          label={isNew ? "Programar banner" : "Guardar cambios"}
        />
      </div>
    </EditorCard>
  );
}

/* ---------- Pestaña principal ---------- */

export function AdminBannersTab({ canUpdate }: { canUpdate: boolean }) {
  const [banners, setBanners] = useState<BannerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [editing, setEditing] = useState<null | "new" | BannerRow>(null);
  const [month, setMonth] = useState<Date>(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/admin/banners");
      if (res.status === 403) {
        setDenied(true);
        setBanners([]);
        return;
      }
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        banners?: BannerRow[];
      };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "No se pudo cargar");
      setBanners(Array.isArray(json.banners) ? json.banners : []);
      setDenied(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudieron cargar los banners");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(reload);
  }, [reload]);

  /** Tras cada mutación: cerrar editor y recargar la lista. */
  const afterMutation = useCallback(async () => {
    setEditing(null);
    await reload();
  }, [reload]);

  const remove = async (b: BannerRow) => {
    if (!canUpdate) {
      toast.error("Requiere permiso settings:update");
      return;
    }
    if (!window.confirm("¿Eliminar este banner?")) return;
    try {
      const res = await apiFetch(`/api/admin/banners?id=${encodeURIComponent(b.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "No se pudo eliminar");
      toast.success("Banner eliminado");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
    }
  };

  const nowMs = Date.now();
  const today = new Date();

  /* --- Calendario: matemática del mes visible --- */
  const year = month.getFullYear();
  const monthIdx = month.getMonth();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const leadingBlanks = (new Date(year, monthIdx, 1).getDay() + 6) % 7;
  const monthStart = new Date(year, monthIdx, 1);
  const monthStartMs = monthStart.getTime();
  const nextMonthMs = new Date(year, monthIdx + 1, 1).getTime();
  const monthLabel = fmtMonth.format(month);
  const monthLabelCap = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);

  const published = banners
    .filter((b) => b.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.startDate ?? "").localeCompare(b.startDate ?? ""));

  /** Puntos del día: banners publicados que cubren esa fecha (máx. 3 + "+N"). */
  const dotsForDay = (day: number): BannerRow[] => {
    const dayStartMs = new Date(year, monthIdx, day).getTime();
    const dayEndMs = new Date(year, monthIdx, day + 1).getTime();
    return published.filter((b) => coversDay(b, dayStartMs, dayEndMs));
  };

  /** Segmentos de las pistas: solapamiento de cada banner con el mes visible. */
  const barRows = published.flatMap((b) => {
    const s = b.startDate ? parseIsoSafe(b.startDate)?.getTime() ?? null : null;
    const e = b.endDate ? parseIsoSafe(b.endDate)?.getTime() ?? null : null;
    const vs = Math.max(s ?? monthStartMs, monthStartMs);
    const ve = Math.min(e ?? nextMonthMs - 1, nextMonthMs - 1);
    if (ve < vs) return [];
    const startIdx = dayIndexOf(new Date(vs), monthStart);
    const endIdx = dayIndexOf(new Date(ve), monthStart);
    return [
      {
        banner: b,
        startCol: startIdx + 1,
        span: Math.max(1, endIdx - startIdx + 1),
        d1: startIdx + 1,
        d2: endIdx + 1,
        alwaysActive: !b.startDate && !b.endDate,
      },
    ];
  });

  const noPermission = "Requiere permiso settings:update";
  const tooltip = canUpdate ? undefined : noPermission;

  return (
    <div className="space-y-5">
      {/* ---------- Encabezado de la pestaña ---------- */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="kicker text-[9px] text-muted-foreground">
            {banners.length} {banners.length === 1 ? "banner" : "banners"} · hero, medio y lateral
          </p>
          <h3 className="font-serif text-lg font-semibold text-ink">Banners programados</h3>
        </div>
        <button
          type="button"
          onClick={() => setEditing("new")}
          disabled={!canUpdate}
          title={tooltip}
          className="focusable bg-gold-gradient inline-flex h-10 items-center gap-2 rounded-full px-5 text-[12.5px] font-semibold text-ink shadow-[0_14px_30px_-12px_rgba(184,153,104,0.8)] transition-transform duration-300 hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100"
        >
          <Plus className="h-4 w-4" />
          Nuevo banner
        </button>
      </div>

      {/* ---------- Editor (alta / edición) ---------- */}
      {editing !== null && (
        <BannerEditor
          key={editing === "new" ? "new" : editing.id}
          banner={editing === "new" ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={afterMutation}
        />
      )}

      {/* ---------- Estados: sin permiso / cargando / vacío ---------- */}
      {denied ? (
        <div className="rounded-[1.75rem] border border-destructive/25 bg-destructive/5 p-8 text-center">
          <TriangleAlert className="mx-auto h-7 w-7 text-destructive" />
          <p className="mt-3 font-serif text-lg italic text-ink">Sin permiso settings:read</p>
          <p className="mt-1.5 text-[12.5px] text-muted-foreground">
            Tu rol actual no puede consultar los banners programados.
          </p>
        </div>
      ) : loading ? (
        <div className={cn(CARD, "flex items-center justify-center gap-3 p-10 text-[13px] text-muted-foreground")}>
          <Loader2 className="h-4 w-4 animate-spin text-gold-deep" />
          Cargando banners…
        </div>
      ) : banners.length === 0 ? (
        <div className="rounded-[1.75rem] border border-dashed border-ink/15 bg-white/70 p-10 text-center">
          <ImagePlus className="mx-auto h-8 w-8 text-gold-deep" />
          <p className="mt-4 font-serif text-xl italic text-ink">Aún no hay banners</p>
          <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-muted-foreground">
            Crea tu primer banner programado (por ejemplo, para el Buen Fin o
            Black Friday) y se activará solo en su fecha.
          </p>
          <button
            type="button"
            onClick={() => setEditing("new")}
            disabled={!canUpdate}
            title={tooltip}
            className="focusable bg-gold-gradient mt-6 inline-flex h-11 items-center gap-2 rounded-full px-6 text-[13px] font-semibold text-ink shadow-[0_14px_30px_-12px_rgba(184,153,104,0.8)] transition-transform duration-300 hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100"
          >
            <Plus className="h-4 w-4" />
            Crear banner
          </button>
        </div>
      ) : (
        <>
          {/* ---------- Lista de banners ---------- */}
          <div className="grid gap-4 md:grid-cols-2">
            {banners.map((b) => {
              const status = statusOf(b, nowMs);
              const meta = STATUS_META[status];
              return (
                <article key={b.id} className={cn(CARD, "p-4")}>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="shrink-0 sm:w-[220px]">
                      {b.imageUrl ? (
                        <Image
                          src={b.imageUrl}
                          alt={b.alt || "Banner"}
                          width={220}
                          height={110}
                          unoptimized
                          className="h-24 w-full rounded-xl object-cover"
                        />
                      ) : (
                        <div className="flex h-24 w-full items-center justify-center rounded-xl bg-pearl-deep text-ink/30">
                          <ImageOff className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="truncate text-[13.5px] font-semibold text-ink">
                        {b.alt || <span className="font-normal italic text-muted-foreground">Sin título</span>}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <Chip className={meta.className}>{meta.label}</Chip>
                        <Chip className="border-ink/12 bg-white uppercase tracking-[0.15em] text-ink/60">
                          {POSITION_CHIP[b.position]}
                        </Chip>
                        <Chip className="border-ink/10 bg-white font-medium text-ink/60">
                          Orden {b.sortOrder}
                        </Chip>
                      </div>
                      <p className="flex items-center gap-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-gold-deep" />
                        {datesLine(b)}
                      </p>
                      <div
                        className="flex items-center justify-end gap-2 pt-1"
                        title={tooltip}
                      >
                        <button
                          type="button"
                          onClick={() => setEditing(b)}
                          disabled={!canUpdate}
                          className="focusable inline-flex h-8 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void remove(b)}
                          disabled={!canUpdate}
                          className="focusable inline-flex h-8 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-medium text-ink transition-colors hover:border-destructive/50 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* ---------- Calendario de publicaciones ---------- */}
          <section className={cn(CARD, "p-5")}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="kicker text-[9px] text-muted-foreground">Programación</p>
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Calendario de publicaciones
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Mes anterior"
                  onClick={() => setMonth(new Date(year, monthIdx - 1, 1))}
                  className="focusable flex h-8 w-8 items-center justify-center rounded-full border border-ink/12 bg-white text-ink/60 transition-colors hover:border-gold hover:text-gold-deep"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[10.5rem] text-center font-serif text-lg font-semibold text-ink">
                  {monthLabelCap}
                </span>
                <button
                  type="button"
                  aria-label="Mes siguiente"
                  onClick={() => setMonth(new Date(year, monthIdx + 1, 1))}
                  className="focusable flex h-8 w-8 items-center justify-center rounded-full border border-ink/12 bg-white text-ink/60 transition-colors hover:border-gold hover:text-gold-deep"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const n = new Date();
                    setMonth(new Date(n.getFullYear(), n.getMonth(), 1));
                  }}
                  className="focusable inline-flex h-8 items-center rounded-full border border-ink/12 bg-white px-3 text-[11px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
                >
                  Hoy
                </button>
              </div>
            </div>

            {/* Leyenda de posiciones */}
            <div className="mt-3 flex flex-wrap items-center gap-4 text-[10px] text-muted-foreground">
              {(["hero", "medium", "side"] as const).map((p) => (
                <span key={p} className="inline-flex items-center gap-1.5">
                  <span className={cn("h-1.5 w-1.5 rounded-full", POSITION_DOT[p])} />
                  {POSITION_LABEL[p]}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full border border-dashed border-ink/35" />
                Siempre activo
              </span>
            </div>

            {/* Cuadrícula mensual */}
            <div className="mt-4 space-y-1">
              <div className="grid grid-cols-7 gap-1">
                {WEEKDAYS.map((w) => (
                  <span
                    key={w}
                    className="text-center text-[9px] font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    {w}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 42 }, (_, i) => {
                  const day = i - leadingBlanks + 1;
                  if (day < 1 || day > daysInMonth) {
                    return (
                      <div
                        key={`blank-${i}`}
                        aria-hidden
                        className="h-14 rounded-lg bg-pearl-deep/40"
                      />
                    );
                  }
                  const isToday =
                    today.getFullYear() === year &&
                    today.getMonth() === monthIdx &&
                    today.getDate() === day;
                  const dayDots = dotsForDay(day).slice(0, 3);
                  const extra = dotsForDay(day).length - dayDots.length;
                  return (
                    <div
                      key={`day-${day}`}
                      className={cn(
                        "h-14 rounded-lg border border-ink/6 bg-white/50 px-1 pt-1",
                        isToday && "border-transparent ring-1 ring-gold-deep"
                      )}
                    >
                      <span
                        className={cn(
                          "block text-center text-[10px]",
                          isToday ? "font-semibold text-gold-deep" : "text-ink/60"
                        )}
                      >
                        {day}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center justify-center gap-0.5">
                        {dayDots.map((d) => (
                          <span
                            key={d.id}
                            title={`${d.alt || POSITION_LABEL[d.position]} · ${POSITION_LABEL[d.position]}`}
                            className={cn("h-1.5 w-1.5 rounded-full", POSITION_DOT[d.position])}
                          />
                        ))}
                        {extra > 0 && (
                          <span className="text-[8px] font-medium text-muted-foreground">
                            +{extra}
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pistas por banner */}
            <div className="mt-4 max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {barRows.length === 0 ? (
                <p className="py-3 text-center text-[11.5px] text-muted-foreground">
                  Ningún banner publicado cubre {monthLabelCap.toLowerCase()}.
                </p>
              ) : (
                barRows.map(({ banner: b, startCol, span, d1, d2, alwaysActive }) => (
                  <div
                    key={b.id}
                    className="grid items-center gap-1.5 md:grid-cols-[180px_1fr] md:gap-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-ink">
                        {b.alt || POSITION_LABEL[b.position]}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {POSITION_CHIP[b.position]}
                      </p>
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                      <div
                        style={{ gridColumn: `${startCol} / span ${span}` }}
                        className={cn(
                          "flex h-6 items-center overflow-hidden rounded-full px-2",
                          POSITION_BAR[b.position],
                          alwaysActive && "border border-dashed border-ink/35"
                        )}
                      >
                        <span className="truncate text-[10px] text-ink">
                          {`${b.alt || POSITION_LABEL[b.position]} · ${d1}–${d2}`}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
