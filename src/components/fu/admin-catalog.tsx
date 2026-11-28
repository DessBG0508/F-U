"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDownUp,
  BadgeCheck,
  ImagePlus,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatMXN } from "@/lib/types";
import { apiFetch } from "@/lib/api-client";
import { INGREDIENT_SUGGESTIONS } from "@/lib/types";
import type { PermissionMap } from "./admin-panel";
import { useModalA11y } from "./use-modal-a11y";

/* ---------- Tipos ---------- */

type VariantRow = {
  id?: string;
  sizeMl: number;
  price: number;
  oldPrice: number | null;
  stock: number;
  sku: string;
  isDefault: boolean;
};

type NoteRow = { noteType: "salida" | "corazon" | "fondo"; ingredient: string };

type ImageRow = {
  id: string;
  url: string;
  alt: string;
  sortOrder: number;
  isPrimary: boolean;
};

type CatalogRow = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  brand: string;
  description: string;
  sku: string;
  category: string;
  categoryId: string;
  categorySlug: string;
  categoryPath: { id: string; slug: string; name: string }[];
  family: string;
  type: string;
  duration: string;
  projection: string;
  price: number;
  comparePrice: number | null;
  isNew: boolean;
  featured: boolean;
  active: boolean;
  rating: number;
  reviews: number;
  image: string;
  sizes: { ml: number; price: number; stock?: number }[];
  minStock: number;
  totalStock: number;
  lowStock: boolean;
  imagesCount: number;
  notesCount: number;
  collections: { id: string; name: string }[];
};

type CategoryNode = {
  id: string;
  slug: string;
  name: string;
  themeColor: string;
  productCount: number;
  children: { id: string; slug: string; name: string; productCount: number }[];
};

type CollectionRow = { id: string; name: string; productIds: string[] };

type NoteGroup = "salida" | "corazon" | "fondo";

const NOTE_GROUPS: { key: NoteGroup; label: string; hint: string }[] = [
  { key: "salida", label: "Salida", hint: "primeros minutos" },
  { key: "corazon", label: "Corazón", hint: "el carácter" },
  { key: "fondo", label: "Fondo", hint: "la estela" },
];

const FAMILY_OPTIONS = [
  "CITRICO", "FLORAL", "ORIENTAL", "AMADERADO",
  "ACUATICO", "GOURMAND", "CUERO", "MINERAL", "KIT",
];
const FORMAT_OPTIONS = ["PERFUME", "ELIXIR", "MIST", "KIT"];
const CATEGORY_TOPS = ["mujer", "hombre", "unisex", "kits"];

const EASE = [0.22, 1, 0.36, 1] as const;

const inputCls =
  "focusable h-11 w-full rounded-full border border-ink/15 bg-white px-4 text-[13px] text-ink placeholder:text-muted-foreground/70 focus:border-gold";

/* ============================================================
 * Pestaña Productos — catálogo Sephora-grade
 * ============================================================ */

export function AdminCatalogTab({
  permissions,
  onChanged,
}: {
  permissions: PermissionMap;
  onChanged?: () => void;
}) {
  const can = (action: string) => permissions.products?.includes(action) ?? false;
  const canCreate = can("create");
  const canUpdate = can("update");
  const canDelete = can("delete");

  const [rows, setRows] = useState<CatalogRow[]>([]);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [collections, setCollections] = useState<CollectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Set<string>>(new Set());

  /* filtros */
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("all");
  const [family, setFamily] = useState("all");
  const [format, setFormat] = useState("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (category !== "all") params.set("categoria", category);
      if (family !== "all") params.set("familia", family);
      if (format !== "all") params.set("formato", format);
      if (lowStockOnly) params.set("stockBajo", "1");
      const res = await apiFetch(`/api/admin/catalog?${params}`);
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error al cargar");
      setRows(json.products as CatalogRow[]);
      setCategories(json.categories as CategoryNode[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [q, category, family, format, lowStockOnly]);

  useEffect(() => {
    const t = setTimeout(load, q ? 320 : 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    apiFetch("/api/admin/collections")
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setCollections(
            (j.collections as (CollectionRow & { productIds: string[] })[]).map(
              (c) => ({ id: c.id, name: c.name, productIds: c.productIds })
            )
          );
        }
      })
      .catch(() => {});
  }, []);

  const toggleRow = (id: string) => {
    setSelection((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const allSelected = rows.length > 0 && rows.every((r) => selection.has(r.id));

  /* Toggle inline de flags */
  const setFlag = async (
    row: CatalogRow,
    flag: "isActive" | "isFeatured" | "isNew",
    value: boolean
  ) => {
    setBusyId(row.id);
    try {
      const body: Record<string, unknown> = { id: row.id };
      body[
        flag === "isActive" ? "isActive" : flag === "isFeatured" ? "isFeatured" : "isNew"
      ] = value;
      const res = await apiFetch("/api/admin/catalog", { method: "PATCH", body });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id
            ? {
                ...r,
                active: flag === "isActive" ? value : r.active,
                featured: flag === "isFeatured" ? value : r.featured,
                isNew: flag === "isNew" ? value : r.isNew,
              }
            : r
        )
      );
      toast.success(
        `${row.name}: ${flag === "isActive" ? (value ? "activado" : "desactivado") : flag === "isFeatured" ? (value ? "destacado" : "sin destaque") : value ? "marcado como nuevo" : "nuevo retirado"}`
      );
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBusyId(null);
    }
  };

  /* Bulk */
  const [bulkBusy, setBulkBusy] = useState(false);
  const runBulk = async (
    action: "activate" | "deactivate" | "collection",
    collectionId?: string
  ) => {
    setBulkBusy(true);
    try {
      const res = await apiFetch("/api/admin/catalog/bulk", {
        method: "POST",
        body: { ids: [...selection], action, ...(collectionId ? { collectionId } : {}) },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success(
        `${action === "collection" ? "Asignados a colección" : action === "activate" ? "Activados" : "Desactivados"}: ${json.affected} producto(s)`
      );
      setSelection(new Set());
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBulkBusy(false);
    }
  };

  const deleteRow = async (row: CatalogRow) => {
    if (!confirm(`¿Eliminar ${row.name} y todas sus variantes?`)) return;
    setBusyId(row.id);
    try {
      const res = await apiFetch("/api/admin/catalog", {
        method: "DELETE",
        body: { id: row.id },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success(`${row.name} eliminado`);
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBusyId(null);
    }
  };

  const lowStockVariants = rows
    .filter((r) => r.active)
    .flatMap((r) =>
      r.sizes
        .filter((s) => (s.stock ?? 0) < 5)
        .map((s) => ({ product: r, size: s }))
    );

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="space-y-6"
    >
      {/* Toolbar */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-5 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nombre, SKU, familia…"
              aria-label="Buscar productos"
              className={cn(inputCls, "pl-10")}
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filtrar por categoría"
            className="focusable h-11 cursor-pointer rounded-full border border-ink/15 bg-white px-4 text-[12.5px] font-medium text-ink"
          >
            <option value="all">Todas las categorías</option>
            {CATEGORY_TOPS.map((top) => {
              const node = categories.find((c) => c.slug === top);
              if (!node) return null;
              return (
                <optgroup key={top} label={node.name}>
                  <option value={top}>{node.name} (todas)</option>
                  {node.children.map((ch) => (
                    <option key={ch.id} value={ch.slug}>
                      {node.name} › {ch.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
          <select
            value={family}
            onChange={(e) => setFamily(e.target.value)}
            aria-label="Filtrar por familia"
            className="focusable h-11 cursor-pointer rounded-full border border-ink/15 bg-white px-4 text-[12.5px] font-medium text-ink"
          >
            <option value="all">Todas las familias</option>
            {FAMILY_OPTIONS.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            aria-label="Filtrar por formato"
            className="focusable h-11 cursor-pointer rounded-full border border-ink/15 bg-white px-4 text-[12.5px] font-medium text-ink"
          >
            <option value="all">Todos los formatos</option>
            {FORMAT_OPTIONS.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          <button
            onClick={() => setLowStockOnly((v) => !v)}
            aria-pressed={lowStockOnly}
            className={cn(
              "focusable flex h-11 items-center gap-2 rounded-full border px-4 text-[12.5px] font-semibold transition-all",
              lowStockOnly
                ? "border-transparent bg-destructive text-white"
                : "border-ink/15 bg-white text-ink hover:border-destructive/50"
            )}
          >
            <AlertTriangle className="h-4 w-4" /> Stock bajo
          </button>
          <button
            onClick={() => load()}
            className="focusable flex h-11 w-11 items-center justify-center rounded-full border border-ink/15 bg-white text-ink hover:border-gold hover:text-gold-deep"
            aria-label="Actualizar catálogo"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </button>
          {canCreate && (
            <button
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
              className="focusable inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[13px] font-semibold text-pearl transition-opacity hover:opacity-85"
            >
              <Plus className="h-4 w-4" /> Nuevo producto
            </button>
          )}
        </div>

        {/* Alertas de bajo stock */}
        {lowStockVariants.length > 0 && (
          <div className="mt-3 rounded-2xl border border-gold-line bg-gold-tint/70 p-3.5">
            <p className="flex items-center gap-2 text-[11.5px] font-semibold text-gold-deep">
              <AlertTriangle className="h-3.5 w-3.5" />
              Bajo stock (&lt; 5 uds): {lowStockVariants.length} variante(s)
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {lowStockVariants.map(({ product, size }) => (
                <span
                  key={`${product.id}-${size.ml}`}
                  className="rounded-full border border-gold-line bg-white px-2.5 py-1 text-[10.5px] font-medium text-ink/75"
                >
                  {product.name} · {size.ml} ml → {size.stock} uds
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Barra de acciones masivas */}
        <AnimatePresence>
          {selection.size > 0 && canUpdate && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.3 }}
              className="overflow-hidden"
            >
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-gold/35 bg-gold-soft/20 p-3">
                <span className="text-[12px] font-semibold text-ink">
                  {selection.size} seleccionado(s)
                </span>
                <button
                  onClick={() => runBulk("activate")}
                  disabled={bulkBusy}
                  className="focusable h-9 rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-semibold text-ink hover:border-success hover:text-success disabled:opacity-60"
                >
                  Activar
                </button>
                <button
                  onClick={() => runBulk("deactivate")}
                  disabled={bulkBusy}
                  className="focusable h-9 rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-semibold text-ink hover:border-destructive hover:text-destructive disabled:opacity-60"
                >
                  Desactivar
                </button>
                {collections.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) runBulk("collection", e.target.value);
                      e.target.value = "";
                    }}
                    aria-label="Asignar selección a colección"
                    className="focusable h-9 cursor-pointer rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-semibold text-ink disabled:opacity-60"
                    disabled={bulkBusy}
                  >
                    <option value="" disabled>
                      Asignar a colección…
                    </option>
                    {collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  onClick={() => setSelection(new Set())}
                  className="focusable ml-auto text-[11.5px] font-medium text-ink/60 underline underline-offset-4 hover:text-ink"
                >
                  Cancelar selección
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Lista */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-5 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-[13px] text-muted-foreground">
            Sin resultados con esos filtros.
          </p>
        ) : (
          <div className="fu-scroll max-h-[640px] space-y-3 overflow-y-auto pr-1">
            {rows.map((r) => (
              <div
                key={r.id}
                className={cn(
                  "rounded-2xl border p-4 transition-colors",
                  r.active
                    ? "border-ink/8 bg-pearl-deep/40 hover:border-gold/40"
                    : "border-dashed border-ink/15 bg-white/60"
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
                  {canUpdate && (
                    <input
                      type="checkbox"
                      checked={selection.has(r.id)}
                      onChange={() => toggleRow(r.id)}
                      aria-label={`Seleccionar ${r.name}`}
                      className="h-4 w-4 shrink-0 accent-gold"
                    />
                  )}
                  <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white">
                    <Image
                      src={r.image}
                      alt={r.name}
                      fill
                      sizes="56px"
                      className="object-contain p-1 mix-blend-multiply"
                    />
                  </span>
                  <div className="min-w-[180px] flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-serif text-[16px] font-semibold text-ink">
                      {r.name}
                      {!r.active && (
                        <span className="rounded-full border border-ink/15 bg-white px-2 py-0.5 text-[9px] font-sans font-medium text-muted-foreground">
                          Desactivado
                        </span>
                      )}
                      {r.lowStock && r.active && (
                        <span className="rounded-full border border-gold-line bg-gold-tint px-2 py-0.5 text-[9px] font-sans font-medium text-gold-deep">
                          Stock bajo
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {r.sku} · {r.categoryPath.map((c) => c.name).join(" › ")} ·{" "}
                      {r.family} · {r.type} · {r.imagesCount} img · {r.notesCount} notas
                      {r.collections.length > 0 &&
                        ` · ${r.collections.map((c) => c.name).join(", ")}`}
                    </p>
                  </div>

                  {/* Variantes con stock */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.sizes.map((s) => {
                      const stock = s.stock ?? 0;
                      return (
                        <span
                          key={s.ml}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[10px] font-medium",
                            stock <= 0
                              ? "border-destructive/30 bg-destructive/10 text-destructive"
                              : stock < 5
                                ? "border-gold-line bg-gold-tint text-gold-deep"
                                : "border-success-line bg-success-soft text-success"
                          )}
                          title={`Stock: ${stock} uds`}
                        >
                          {s.ml} ml · {formatMXN(s.price)} · {stock} uds
                        </span>
                      );
                    })}
                  </div>

                  {/* Toggles */}
                  {canUpdate && (
                    <div className="flex items-center gap-2">
                      {busyId === r.id && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-deep" />
                      )}
                      <InlineToggle
                        label="Activo"
                        checked={r.active}
                        onChange={(v) => setFlag(r, "isActive", v)}
                      />
                      <InlineToggle
                        label="Destacado"
                        checked={r.featured}
                        onChange={(v) => setFlag(r, "isFeatured", v)}
                      />
                      <InlineToggle
                        label="Nuevo"
                        checked={r.isNew}
                        onChange={(v) => setFlag(r, "isNew", v)}
                      />
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setEditing(r);
                        setEditorOpen(true);
                      }}
                      className="focusable inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-semibold text-ink hover:border-gold hover:text-gold-deep"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </button>
                    {canDelete && (
                      <button
                        onClick={() => deleteRow(r)}
                        disabled={busyId === r.id}
                        aria-label={`Eliminar ${r.name}`}
                        className="focusable flex h-9 w-9 items-center justify-center rounded-full border border-destructive/40 bg-white text-destructive hover:bg-destructive/10 disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Editor */}
      <AnimatePresence>
        {editorOpen && (
          <CatalogEditor
            key={editing?.id ?? "new"}
            row={editing}
            categories={categories}
            canDelete={canDelete}
            onClose={() => setEditorOpen(false)}
            onSaved={async () => {
              setEditorOpen(false);
              await load();
              onChanged?.();
            }}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/* ---------- Toggle inline ---------- */

function InlineToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      className={cn(
        "focusable relative h-6 w-11 shrink-0 rounded-full transition-colors duration-300",
        checked ? "bg-success" : "bg-ink/20"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-300",
          checked ? "left-[22px]" : "left-0.5"
        )}
      />
    </button>
  );
}

/* ============================================================
 * Editor de producto (crear/editar)
 * ============================================================ */

type EditorForm = {
  slug: string;
  name: string;
  subtitle: string;
  brand: string;
  description: string;
  categoryId: string;
  family: string;
  format: string;
  duration: string;
  projection: string;
  isActive: boolean;
  isFeatured: boolean;
  isNew: boolean;
  variants: VariantRow[];
  notes: NoteRow[];
};

function emptyForm(categoryId: string): EditorForm {
  return {
    slug: "",
    name: "",
    subtitle: "",
    brand: "F&U Perfumes",
    description: "",
    categoryId,
    family: "FLORAL",
    format: "PERFUME",
    duration: "8-10 horas",
    projection: "Moderada-Alta",
    isActive: true,
    isFeatured: false,
    isNew: true,
    variants: [
      { sizeMl: 30, price: 0, oldPrice: null, stock: 0, sku: "", isDefault: false },
    ],
    notes: [],
  };
}

function CatalogEditor({
  row,
  categories,
  onClose,
  onSaved,
}: {
  row: CatalogRow | null;
  categories: CategoryNode[];
  canDelete: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isEdit = Boolean(row);
  const firstRealCategory =
    categories.find((c) => CATEGORY_TOPS.includes(c.slug) && c.children.length > 0)
      ?.children[0]?.id ?? categories[0]?.id ?? "";
  const [form, setForm] = useState<EditorForm>(() =>
    row
      ? {
          slug: row.slug,
          name: row.name,
          subtitle: row.subtitle,
          brand: row.brand,
          description: row.description,
          categoryId: row.categoryId,
          family: row.family,
          format: row.type,
          duration: row.duration,
          projection: row.projection,
          isActive: row.active,
          isFeatured: row.featured,
          isNew: row.isNew,
          variants: row.sizes.map((s) => ({
            sizeMl: s.ml,
            price: s.price,
            oldPrice: row.comparePrice && s.price === row.price ? row.comparePrice : null,
            stock: s.stock ?? 0,
            sku: "",
            isDefault: false,
          })),
          notes: [],
        }
      : emptyForm(firstRealCategory)
  );

  /* Al editar, traer variantes/notas reales desde la API */
  const [images, setImages] = useState<ImageRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  /* AUDITORÍA A6 — Escape + focus trap + focus return (equivalente Radix). */
  const panelRef = useRef<HTMLDivElement>(null);
  useModalA11y(panelRef, onClose);

  useEffect(() => {
    if (!row) return;
    apiFetch(`/api/catalog/${row.slug}`)
      .then((r) => r.json())
      .then((j) => {
        if (!j.ok) return;
        const d = j.product;
        setImages(
          d.images.map((i: ImageRow) => ({
            id: i.id,
            url: i.url,
            alt: i.alt,
            sortOrder: i.sortOrder,
            isPrimary: i.isPrimary,
          }))
        );
        setForm((f) => ({
          ...f,
          variants: d.variants.map((v: VariantRow) => ({
            id: v.id,
            sizeMl: v.sizeMl,
            price: v.price,
            oldPrice: v.oldPrice,
            stock: v.stock,
            sku: v.sku,
            isDefault: v.isDefault,
          })),
          notes: [
            ...d.notes.salida.map((ingredient: string) => ({ noteType: "salida" as NoteGroup, ingredient })),
            ...d.notes.corazon.map((ingredient: string) => ({ noteType: "corazon" as NoteGroup, ingredient })),
            ...d.notes.fondo.map((ingredient: string) => ({ noteType: "fondo" as NoteGroup, ingredient })),
          ],
        }));
      })
      .catch(() => {});
  }, [row]);

  const set = (patch: Partial<EditorForm>) => setForm((f) => ({ ...f, ...patch }));

  /* --- Imágenes: compresión WebP + thumbnail en cliente --- */
  const handleFiles = async (files: FileList | null) => {
    if (!files || !row) return;
    setUploading(true);
    try {
      for (const file of Array.from(files).slice(0, 6)) {
        if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
          toast.error(`${file.name}: formato no soportado`);
          continue;
        }
        const bitmap = await createImageBitmap(file);
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        /* WebP calidad 0.82 + miniatura 400px (misma fuente, escalada) */
        const thumbCanvas = document.createElement("canvas");
        thumbCanvas.width = 400;
        thumbCanvas.height = Math.round((400 / canvas.width) * canvas.height);
        thumbCanvas
          .getContext("2d")!
          .drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        const dataUrl =
          canvas.toDataURL("image/webp", 0.82).startsWith("data:image/webp")
            ? canvas.toDataURL("image/webp", 0.82)
            : canvas.toDataURL("image/jpeg", 0.85);
        const res = await apiFetch("/api/admin/catalog/images", {
          method: "POST",
          body: {
            productId: row.id,
            url: dataUrl,
            alt: `${form.name || row.name} — vista ${images.length + 1}`,
            makePrimary: images.length === 0,
          },
        });
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.error ?? "Error al subir");
        setImages((prev) => [...prev, json.image]);
        toast.success(`Imagen ${images.length + 1} añadida (WebP comprimido)`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al subir imagen");
    } finally {
      setUploading(false);
    }
  };

  const makePrimary = async (img: ImageRow) => {
    try {
      const res = await apiFetch("/api/admin/catalog/images", {
        method: "PATCH",
        body: { id: img.id, isPrimary: true },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      setImages((prev) => prev.map((i) => ({ ...i, isPrimary: i.id === img.id })));
      toast.success("Imagen principal actualizada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  const removeImage = async (img: ImageRow) => {
    try {
      const res = await apiFetch("/api/admin/catalog/images", {
        method: "DELETE",
        body: { id: img.id },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      setImages((prev) => prev.filter((i) => i.id !== img.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    }
  };

  /* --- Variantes --- */
  const updateVariant = (idx: number, patch: Partial<VariantRow>) => {
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v, i) => (i === idx ? { ...v, ...patch } : v)),
    }));
  };
  const addVariant = () => {
    setForm((f) => ({
      ...f,
      variants: [
        ...f.variants,
        { sizeMl: 50, price: 0, oldPrice: null, stock: 0, sku: "", isDefault: false },
      ],
    }));
  };
  const removeVariant = async (idx: number) => {
    const v = form.variants[idx];
    if (v.id) {
      try {
        const res = await apiFetch("/api/admin/catalog/variants", {
          method: "DELETE",
          body: { id: v.id },
        });
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Error");
        return;
      }
    }
    setForm((f) => ({ ...f, variants: f.variants.filter((_, i) => i !== idx) }));
  };

  /* --- Notas --- */
  const addNote = (group: NoteGroup, ingredient: string) => {
    if (!ingredient.trim()) return;
    setForm((f) => ({
      ...f,
      notes: [...f.notes, { noteType: group, ingredient: ingredient.trim() }],
    }));
  };
  const removeNote = (idx: number) =>
    setForm((f) => ({ ...f, notes: f.notes.filter((_, i) => i !== idx) }));

  /* --- Guardar --- */
  const save = async () => {
    setSaving(true);
    try {
      if (!form.name.trim() || !form.description.trim()) {
        throw new Error("Nombre y descripción son obligatorios");
      }
      if (form.variants.length === 0) {
        throw new Error("Añade al menos una variante");
      }
      if (form.variants.some((v) => v.price <= 0)) {
        throw new Error("Cada variante necesita un precio");
      }
      const variantPayload = form.variants.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        sizeMl: v.sizeMl,
        price: v.price,
        oldPrice: v.oldPrice,
        stock: v.stock,
        sku: v.sku || undefined,
        isDefault: v.isDefault,
      }));

      if (isEdit && row) {
        await apiFetch("/api/admin/catalog", {
          method: "PATCH",
          body: {
            id: row.id,
            name: form.name,
            subtitle: form.subtitle,
            brand: form.brand,
            description: form.description,
            categoryId: form.categoryId,
            family: form.family,
            format: form.format,
            duration: form.duration,
            projection: form.projection,
            isActive: form.isActive,
            isFeatured: form.isFeatured,
            isNew: form.isNew,
          },
        }).then(async (r) => {
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j.error ?? "Error al guardar");
        });

        await apiFetch("/api/admin/catalog/notes", {
          method: "POST",
          body: { productId: row.id, notes: form.notes },
        }).then(async (r) => {
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j.error ?? "Error en notas");
        });

        for (const v of variantPayload) {
          const res = await apiFetch("/api/admin/catalog/variants", {
            method: "POST",
            body: { productId: row.id, ...v },
          });
          const j = await res.json();
          if (!res.ok || !j.ok) throw new Error(j.error ?? "Error en variantes");
        }
        toast.success(`${form.name} actualizado`);
      } else {
        /* Crear: slug desde el nombre */
        const slug =
          form.slug.trim() ||
          form.name
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
        const res = await apiFetch("/api/admin/catalog", {
          method: "POST",
          body: {
            slug,
            name: form.name,
            subtitle: form.subtitle,
            brand: form.brand,
            description: form.description,
            categoryId: form.categoryId,
            family: form.family,
            format: form.format,
            duration: form.duration,
            projection: form.projection,
            isActive: form.isActive,
            isFeatured: form.isFeatured,
            isNew: form.isNew,
            variants: variantPayload,
            notes: form.notes,
          },
        });
        const j = await res.json();
        if (!res.ok || !j.ok) throw new Error(j.error ?? "Error al crear");
        toast.success(`${form.name} creado con ${variantPayload.length} variante(s)`);
      }
      await onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async () => {
    if (!row) return;
    if (!confirm(`¿Eliminar ${row.name} y todas sus variantes?`)) return;
    setDeleting(true);
    try {
      const res = await apiFetch("/api/admin/catalog", {
        method: "DELETE",
        body: { id: row.id },
      });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j.error ?? "Error");
      toast.success(`${row.name} eliminado`);
      await onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] flex items-start justify-center bg-ink/50 px-4 py-6 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? `Editar ${row?.name}` : "Nuevo producto"}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.4, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
        ref={panelRef}
        className="fu-scroll max-h-full w-full max-w-3xl overflow-y-auto rounded-[2rem] border border-ink/10 bg-white p-6 shadow-[0_40px_90px_-30px_rgba(42,31,38,0.55)]"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="kicker text-[9px] text-gold-deep">
              {isEdit ? `Editar · ${row?.sku}` : "Nuevo producto"}
            </p>
            <h3 className="mt-1 font-serif text-2xl font-semibold text-ink">
              {isEdit ? row?.name : "Alta en el catálogo"}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar editor"
            className="focusable rounded-full p-2 text-ink/50 hover:bg-pearl hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* --- Datos generales --- */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">Nombre *</span>
            <input
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              className={inputCls}
              aria-label="Nombre del producto"
            />
          </label>
          <label className="block">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">Subtítulo</span>
            <input
              value={form.subtitle}
              onChange={(e) => set({ subtitle: e.target.value })}
              className={inputCls}
              aria-label="Subtítulo"
            />
          </label>
          <label className="block">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">Marca</span>
            <input
              value={form.brand}
              onChange={(e) => set({ brand: e.target.value })}
              className={inputCls}
              aria-label="Marca"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">Descripción *</span>
            <textarea
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
              rows={3}
              className="focusable fu-scroll w-full rounded-2xl border border-ink/15 bg-white px-4 py-3 text-[13px] text-ink focus:border-gold"
              aria-label="Descripción"
            />
          </label>

          {/* Selector de categoría en árbol */}
          <label className="block">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
              Categoría (árbol) *
            </span>
            <select
              value={form.categoryId}
              onChange={(e) => set({ categoryId: e.target.value })}
              className={cn(inputCls, "cursor-pointer")}
              aria-label="Categoría"
            >
              {categories
                .filter((c) => CATEGORY_TOPS.includes(c.slug))
                .map((top) => (
                  <optgroup key={top.id} label={top.name}>
                    <option value={top.id}>{top.name} (general)</option>
                    {top.children.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {top.name} › {ch.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </label>
          <label className="block">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">Familia olfativa *</span>
            <select
              value={form.family}
              onChange={(e) => set({ family: e.target.value })}
              className={cn(inputCls, "cursor-pointer")}
              aria-label="Familia"
            >
              {FAMILY_OPTIONS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">Formato *</span>
            <select
              value={form.format}
              onChange={(e) => set({ format: e.target.value })}
              className={cn(inputCls, "cursor-pointer")}
              aria-label="Formato"
            >
              {FORMAT_OPTIONS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">Duración</span>
            <input
              value={form.duration}
              onChange={(e) => set({ duration: e.target.value })}
              className={inputCls}
              aria-label="Duración"
            />
          </label>
          <label className="block">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">Proyección</span>
            <input
              value={form.projection}
              onChange={(e) => set({ projection: e.target.value })}
              className={inputCls}
              aria-label="Proyección"
            />
          </label>
          <div className="flex items-center gap-4 sm:col-span-2">
            <InlineToggle label="Activo" checked={form.isActive} onChange={(v) => set({ isActive: v })} />
            <span className="text-[12.5px] text-ink/80">Activo</span>
            <InlineToggle label="Destacado" checked={form.isFeatured} onChange={(v) => set({ isFeatured: v })} />
            <span className="text-[12.5px] text-ink/80">Destacado</span>
            <InlineToggle label="Nuevo" checked={form.isNew} onChange={(v) => set({ isNew: v })} />
            <span className="text-[12.5px] text-ink/80">Nuevo</span>
          </div>
        </div>

        {/* --- Variantes --- */}
        <div className="mt-6">
          <div className="flex items-center justify-between">
            <p className="kicker text-[9px] text-muted-foreground">
              Variantes · stock por tamaño
            </p>
            <button
              onClick={addVariant}
              className="focusable inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-semibold text-ink hover:border-gold hover:text-gold-deep"
            >
              <Plus className="h-3.5 w-3.5" /> Añadir variante
            </button>
          </div>
          <div className="mt-2 space-y-2">
            {form.variants.map((v, idx) => (
              <div
                key={idx}
                className="grid grid-cols-2 items-end gap-2 rounded-2xl border border-ink/8 bg-pearl-deep/40 p-3 sm:grid-cols-[80px_90px_90px_80px_1fr_44px]"
              >
                <label className="block">
                  <span className="kicker mb-1 block text-[8px] text-muted-foreground">ml</span>
                  <input
                    type="number"
                    min={2}
                    value={v.sizeMl}
                    onChange={(e) => updateVariant(idx, { sizeMl: Number(e.target.value) })}
                    className="focusable h-10 w-full rounded-xl border border-ink/15 bg-white px-2 text-[12.5px]"
                    aria-label="Tamaño en ml"
                  />
                </label>
                <label className="block">
                  <span className="kicker mb-1 block text-[8px] text-muted-foreground">Precio MXN</span>
                  <input
                    type="number"
                    min={1}
                    value={v.price}
                    onChange={(e) => updateVariant(idx, { price: Number(e.target.value) })}
                    className="focusable h-10 w-full rounded-xl border border-ink/15 bg-white px-2 text-[12.5px]"
                    aria-label="Precio"
                  />
                </label>
                <label className="block">
                  <span className="kicker mb-1 block text-[8px] text-muted-foreground">Antes MXN</span>
                  <input
                    type="number"
                    min={0}
                    value={v.oldPrice ?? ""}
                    onChange={(e) =>
                      updateVariant(idx, { oldPrice: e.target.value ? Number(e.target.value) : null })
                    }
                    className="focusable h-10 w-full rounded-xl border border-ink/15 bg-white px-2 text-[12.5px]"
                    aria-label="Precio anterior"
                  />
                </label>
                <label className="block">
                  <span className="kicker mb-1 block text-[8px] text-muted-foreground">Stock</span>
                  <input
                    type="number"
                    min={0}
                    value={v.stock}
                    onChange={(e) => updateVariant(idx, { stock: Number(e.target.value) })}
                    className={cn(
                      "focusable h-10 w-full rounded-xl border bg-white px-2 text-[12.5px]",
                      v.stock > 0 && v.stock < 5
                        ? "border-gold-line text-gold-deep"
                        : v.stock <= 0
                          ? "border-destructive/40 text-destructive"
                          : "border-ink/15"
                    )}
                    aria-label="Stock"
                  />
                </label>
                <label className="block">
                  <span className="kicker mb-1 block text-[8px] text-muted-foreground">
                    SKU {v.sku ? "" : "(auto)"}
                  </span>
                  <input
                    value={v.sku}
                    onChange={(e) => updateVariant(idx, { sku: e.target.value })}
                    placeholder="auto"
                    className="focusable h-10 w-full rounded-xl border border-ink/15 bg-white px-2 font-mono text-[11px]"
                    aria-label="SKU de la variante"
                  />
                </label>
                <button
                  onClick={() => removeVariant(idx)}
                  disabled={form.variants.length === 1}
                  aria-label={`Quitar variante ${v.sizeMl} ml`}
                  className="focusable flex h-10 w-10 items-center justify-center justify-self-end rounded-xl border border-destructive/40 bg-white text-destructive hover:bg-destructive/10 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* --- Notas olfativas con autocompletado --- */}
        <div className="mt-6">
          <p className="kicker text-[9px] text-muted-foreground">
            Pirámide olfativa · autocompletado
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {NOTE_GROUPS.map((g) => {
              const list = form.notes
                .map((n, i) => ({ ...n, i }))
                .filter((n) => n.noteType === g.key);
              return (
                <div key={g.key} className="rounded-2xl border border-ink/8 bg-pearl-deep/40 p-3">
                  <p className="text-[12px] font-semibold text-ink">
                    {g.label}{" "}
                    <span className="font-normal italic text-muted-foreground">· {g.hint}</span>
                  </p>
                  <datalist id={`ingredients-${g.key}`}>
                    {INGREDIENT_SUGGESTIONS.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const input = e.currentTarget.elements.namedItem(
                        "ingredient"
                      ) as HTMLInputElement | null;
                      if (input) {
                        addNote(g.key, input.value);
                        e.currentTarget.reset();
                      }
                    }}
                  >
                    <input
                      name="ingredient"
                      list={`ingredients-${g.key}`}
                      placeholder="Ej. Bergamota…"
                      aria-label={`Añadir nota de ${g.label}`}
                      className="focusable mt-2 h-9 w-full rounded-xl border border-ink/15 bg-white px-3 text-[12px]"
                    />
                  </form>
                  <ul className="mt-2 space-y-1.5">
                    {list.map((n) => (
                      <li
                        key={`${g.key}-${n.i}`}
                        className="flex items-center justify-between rounded-xl bg-white px-2.5 py-1.5 text-[12px] text-ink/80"
                      >
                        {n.ingredient}
                        <button
                          onClick={() => removeNote(n.i)}
                          aria-label={`Quitar ${n.ingredient}`}
                          className="focusable rounded-full p-1 text-ink/40 hover:bg-destructive/10 hover:text-destructive"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>

        {/* --- Galería (solo edición) --- */}
        {isEdit && row && (
          <div className="mt-6">
            <p className="kicker text-[9px] text-muted-foreground">
              Galería · drag &amp; drop (WebP automático) · marca la principal
            </p>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                void handleFiles(e.dataTransfer.files);
              }}
              onClick={() => fileRef.current?.click()}
              className={cn(
                "mt-2 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors",
                dragOver
                  ? "border-gold bg-gold-soft/25"
                  : "border-ink/15 bg-pearl-deep/30 hover:border-gold/50"
              )}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") fileRef.current?.click();
              }}
              aria-label="Zona para subir imágenes del producto"
            >
              {uploading ? (
                <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
              ) : (
                <>
                  <ImagePlus className="h-5 w-5 text-gold-deep" />
                  <p className="mt-2 text-[12px] text-ink/75">
                    Arrastra imágenes aquí o haz clic · JPG/PNG/WebP → WebP optimizado
                  </p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    Mínimo recomendado: 3 (frontal · reverso · lifestyle)
                  </p>
                </>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
              aria-label="Subir imágenes"
            />
            {images.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
                {images.map((img) => (
                  <div
                    key={img.id}
                    className={cn(
                      "group relative aspect-square overflow-hidden rounded-xl border-2 bg-white",
                      img.isPrimary ? "border-gold" : "border-ink/8"
                    )}
                  >
                    <Image
                      src={img.url}
                      alt={img.alt}
                      fill
                      sizes="120px"
                      className="object-contain p-1 mix-blend-multiply"
                    />
                    {img.isPrimary && (
                      <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full bg-gold-gradient px-1.5 py-0.5 text-[8px] font-semibold text-ink">
                        <BadgeCheck className="h-2.5 w-2.5" /> Principal
                      </span>
                    )}
                    <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-white/85 p-1 opacity-0 transition-opacity group-hover:opacity-100">
                      {!img.isPrimary && (
                        <button
                          onClick={() => makePrimary(img)}
                          aria-label="Marcar como principal"
                          className="focusable rounded-full bg-pearl p-1 text-gold-deep hover:bg-gold-soft"
                        >
                          <Star className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        onClick={() => removeImage(img)}
                        aria-label="Eliminar imagen"
                        className="focusable rounded-full bg-pearl p-1 text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* --- Acciones --- */}
        <div className="mt-7 flex flex-wrap items-center justify-end gap-2">
          {isEdit && (
            <button
              onClick={deleteProduct}
              disabled={deleting}
              className="focusable mr-auto inline-flex h-11 items-center gap-2 rounded-full border border-destructive/40 bg-white px-4 text-[12.5px] font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-60"
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              <Trash2 className="h-3.5 w-3.5" /> Eliminar producto
            </button>
          )}
          <button
            onClick={onClose}
            className="focusable h-11 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink hover:border-ink/40"
          >
            Cancelar
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="focusable bg-gold-gradient inline-flex h-11 items-center gap-2 rounded-full px-6 text-[13px] font-semibold text-ink disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {isEdit ? "Guardar cambios" : "Crear producto"}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
