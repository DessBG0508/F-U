"use client";

import { motion } from "framer-motion";
import {
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { FAMILY_OPTIONS, formatMXN } from "@/lib/types";
import type { SizeOption } from "@/lib/types";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import {
  Field,
  ImageField,
  RemoveButton,
  SaveButton,
  SelectField,
  TextAreaField,
  ToggleField,
} from "./admin-fields";

/* ---------- Pestaña Productos: CRUD completo ---------- */

type AdminProduct = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  category: string;
  family: string;
  type: string;
  description: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  duration: string;
  projection: string;
  sizes: SizeOption[];
  price: number;
  comparePrice: number | null;
  isNew: boolean;
  featured: boolean;
  active: boolean;
  rating: number;
  reviews: number;
  image: string;
};

const EASE = [0.22, 1, 0.36, 1] as const;

const CATEGORY_OPTIONS = [
  { value: "MUJER", label: "Mujer" },
  { value: "HOMBRE", label: "Hombre" },
  { value: "UNISEX", label: "Unisex" },
  { value: "KIT", label: "Kit" },
];

const FAMILY_SELECT = [
  { value: "CITRICO", label: "Cítrico" },
  { value: "FLORAL", label: "Floral" },
  { value: "ORIENTAL", label: "Oriental" },
  { value: "AMADERADO", label: "Amaderado" },
  { value: "ACUATICO", label: "Acuático" },
  { value: "GOURMAND", label: "Gourmand" },
  { value: "CUERO", label: "Cuero" },
  { value: "MINERAL", label: "Mineral" },
  { value: "KIT", label: "Colección" },
];

const TYPE_SELECT = [
  { value: "PERFUME", label: "Eau de Parfum" },
  { value: "ELIXIR", label: "Elixir" },
  { value: "MIST", label: "Body Mist" },
  { value: "KIT", label: "Set" },
];

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

const emptyForm = (): AdminProduct => ({
  id: "",
  slug: "",
  name: "",
  subtitle: "",
  category: "UNISEX",
  family: "ORIENTAL",
  type: "PERFUME",
  description: "",
  notesTop: "",
  notesHeart: "",
  notesBase: "",
  duration: "8-10 horas",
  projection: "Moderada",
  sizes: [{ ml: 50, price: 45 }],
  price: 45,
  comparePrice: null,
  isNew: true,
  featured: false,
  active: true,
  rating: 4.5,
  reviews: 32,
  image: "",
});

export function AdminProductsTab({ onChanged }: { onChanged?: () => void }) {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [isNewProduct, setIsNewProduct] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/admin/products");
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      setProducts(json.products as AdminProduct[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(load);
  }, [load]);

  const patch = async (id: string, body: Record<string, unknown>, msg: string) => {
    setBusyId(id);
    try {
      const res = await apiFetch("/api/admin/products", {
        method: "PATCH",
        body: { id, ...body },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success(msg);
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al actualizar");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (p: AdminProduct) => {
    if (!confirm(`¿Eliminar "${p.name}" definitivamente?`)) return;
    setBusyId(p.id);
    try {
      const res = await apiFetch(`/api/admin/products?id=${encodeURIComponent(p.id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success("Producto eliminado");
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al eliminar");
    } finally {
      setBusyId(null);
    }
  };

  const openNew = () => {
    setIsNewProduct(true);
    setEditing(emptyForm());
  };

  const openEdit = (p: AdminProduct) => {
    setIsNewProduct(false);
    setEditing({ ...p, sizes: p.sizes.map((s) => ({ ...s })) });
  };

  const save = async () => {
    if (!editing) return;
    const f = editing;
    if (f.name.trim().length < 2) {
      toast.error("Escribe el nombre del producto");
      return;
    }
    if (f.image.trim().length < 1) {
      toast.error("Agrega una imagen (sube un archivo o pega una ruta)");
      return;
    }
    const slug = (f.slug.trim() || slugify(f.name)).replace(/(^-|-$)/g, "");
    if (slug.length < 2) {
      toast.error("El slug no es válido");
      return;
    }
    if (f.sizes.length === 0) {
      toast.error("Agrega al menos un tamaño (ml)");
      return;
    }
    for (const s of f.sizes) {
      if (!Number.isFinite(s.ml) || s.ml <= 0) {
        toast.error("Cada tamaño necesita un número de ml válido");
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        slug,
        name: f.name.trim(),
        subtitle: f.subtitle.trim() || f.name.trim(),
        category: f.category,
        family: f.family,
        type: f.type,
        description: f.description.trim(),
        notesTop: f.notesTop,
        notesHeart: f.notesHeart,
        notesBase: f.notesBase,
        duration: f.duration,
        projection: f.projection,
        sizes: f.sizes.map((s) => ({
          ml: Math.round(Number(s.ml)),
          ...(s.label ? { label: s.label } : {}),
          price: Math.round(Number(s.price) || 0),
          ...(s.image ? { image: s.image } : {}),
        })),
        price: Math.round(Number(f.price) || 0),
        comparePrice:
          f.comparePrice && Number(f.comparePrice) > 0
            ? Math.round(Number(f.comparePrice))
            : null,
        isNew: f.isNew,
        featured: f.featured,
        active: f.active,
        rating: Number(f.rating) || 4.5,
        reviews: Math.round(Number(f.reviews) || 0),
        image: f.image.trim(),
      };

      const res = await apiFetch("/api/admin/products", {
        method: isNewProduct ? "POST" : "PATCH",
        body: isNewProduct ? payload : { id: f.id, ...payload },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success(isNewProduct ? "Producto creado" : "Producto actualizado");
      setEditing(null);
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[200px] items-center justify-center rounded-[2rem] border border-ink/8 bg-white/85">
        <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabecera */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="kicker text-[9px] text-muted-foreground">
              Catálogo de la selección F&U
            </p>
            <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
              Productos ({products.length})
            </h3>
          </div>
          <button
            onClick={openNew}
            className="focusable bg-gold-gradient inline-flex h-11 items-center gap-2 rounded-full px-5 text-[13px] font-semibold text-ink shadow-[0_14px_30px_-12px_rgba(184,153,104,0.8)] transition-transform duration-300 hover:scale-[1.02]"
          >
            <Plus className="h-4 w-4" /> Agregar producto
          </button>
        </div>

        {/* Lista */}
        <div className="fu-scroll mt-5 max-h-[620px] space-y-3 overflow-y-auto pr-1">
          {products.map((p, i) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: Math.min(i * 0.03, 0.3), ease: EASE }}
              className={cn(
                "flex flex-wrap items-center gap-3 rounded-2xl border p-3.5 transition-colors sm:flex-nowrap",
                p.active
                  ? "border-ink/8 bg-pearl-deep/40 hover:border-gold/40"
                  : "border-ink/8 bg-ink/3 opacity-70 hover:border-gold/40"
              )}
            >
              <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-ink/8 bg-white">
                <Image
                  src={p.image}
                  alt={p.name}
                  fill
                  sizes="56px"
                  className="object-contain p-1"
                  unoptimized
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-ink">
                  {p.name}
                  {p.featured && (
                    <Sparkles className="ml-1.5 inline h-3.5 w-3.5 text-gold-bright" />
                  )}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {p.category} · {p.type} ·{" "}
                  {p.sizes.map((s) => `${s.ml}ml`).join(" / ")} ·{" "}
                  {formatMXN(p.price)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {busyId === p.id && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-deep" />
                )}
                <button
                  onClick={() => patch(p.id, { active: !p.active }, p.active ? "Producto desactivado" : "Producto activado")}
                  disabled={busyId === p.id}
                  aria-label={p.active ? "Desactivar" : "Activar"}
                  title={p.active ? "Desactivar producto" : "Activar producto"}
                  className={cn(
                    "focusable flex h-9 w-9 items-center justify-center rounded-full border transition-colors",
                    p.active
                      ? "border-ink/12 bg-white text-ink/70 hover:border-gold hover:text-gold-deep"
                      : "border-ink/12 bg-white text-ink/40 hover:border-gold hover:text-gold-deep"
                  )}
                >
                  {p.active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
                <button
                  onClick={() => patch(p.id, { featured: !p.featured }, p.featured ? "Quitado del carrusel" : "Agregado al carrusel destacado")}
                  disabled={busyId === p.id}
                  aria-label="Destacado"
                  aria-pressed={p.featured}
                  title={p.featured ? "Quitar del carrusel" : "Mostrar en el carrusel del inicio"}
                  className={cn(
                    "focusable flex h-9 w-9 items-center justify-center rounded-full border transition-colors",
                    p.featured
                      ? "border-gold bg-gold-soft/40 text-gold-deep"
                      : "border-ink/12 bg-white text-ink/60 hover:border-gold hover:text-gold-deep"
                  )}
                >
                  <Sparkles className="h-4 w-4" />
                </button>
                <button
                  onClick={() => openEdit(p)}
                  aria-label={`Editar ${p.name}`}
                  title="Editar"
                  className="focusable flex h-9 w-9 items-center justify-center rounded-full border border-ink/12 bg-white text-ink/70 transition-colors hover:border-gold hover:text-gold-deep"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <RemoveButton onClick={() => remove(p)} label={`Eliminar ${p.name}`} />
              </div>
            </motion.div>
          ))}
          {products.length === 0 && (
            <p className="py-10 text-center text-[13px] text-muted-foreground">
              Aún no hay productos. Agrega el primero.
            </p>
          )}
        </div>
      </section>

      {/* Editor */}
      {editing && (
        <section className="rounded-[2rem] border border-gold/30 bg-white/90 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
          <div className="flex items-center justify-between">
            <div>
              <p className="kicker text-[9px] text-gold-deep">
                {isNewProduct ? "Nuevo producto" : `Editando · ${editing.name}`}
              </p>
              <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
                {isNewProduct ? "Agregar producto" : "Editar producto"}
              </h3>
            </div>
            <button
              onClick={() => setEditing(null)}
              className="focusable inline-flex h-10 items-center rounded-full border border-ink/15 bg-white px-4 text-[12.5px] font-medium text-ink hover:border-gold"
            >
              Cerrar
            </button>
          </div>

          <div className="fu-scroll mt-5 max-h-[560px] space-y-4 overflow-y-auto pr-1">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Nombre"
                value={editing.name}
                onChange={(v) =>
                  setEditing({
                    ...editing,
                    name: v,
                    slug: isNewProduct || !editing.slug ? slugify(v) : editing.slug,
                  })
                }
                placeholder="Ej. Aurelia Noir"
              />
              <Field
                label="Slug (URL)"
                value={editing.slug}
                onChange={(v) => setEditing({ ...editing, slug: slugify(v) })}
                placeholder="aurelia-noir"
              />
              <Field
                label="Subtítulo"
                value={editing.subtitle}
                onChange={(v) => setEditing({ ...editing, subtitle: v })}
                placeholder="Ej. Oriental dorado"
                className="sm:col-span-2"
              />
              <SelectField
                label="Categoría"
                value={editing.category}
                onChange={(v) => setEditing({ ...editing, category: v })}
                options={CATEGORY_OPTIONS}
              />
              <SelectField
                label="Familia olfativa"
                value={editing.family}
                onChange={(v) => setEditing({ ...editing, family: v })}
                options={FAMILY_SELECT}
              />
              <SelectField
                label="Tipo de producto"
                value={editing.type}
                onChange={(v) => setEditing({ ...editing, type: v })}
                options={TYPE_SELECT}
              />
              <Field
                label="Duración"
                value={editing.duration}
                onChange={(v) => setEditing({ ...editing, duration: v })}
              />
              <Field
                label="Proyección"
                value={editing.projection}
                onChange={(v) => setEditing({ ...editing, projection: v })}
              />
            </div>

            <TextAreaField
              label="Descripción"
              value={editing.description}
              onChange={(v) => setEditing({ ...editing, description: v })}
              rows={3}
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <Field
                label="Notas de salida"
                value={editing.notesTop}
                onChange={(v) => setEditing({ ...editing, notesTop: v })}
              />
              <Field
                label="Notas de corazón"
                value={editing.notesHeart}
                onChange={(v) => setEditing({ ...editing, notesHeart: v })}
              />
              <Field
                label="Notas de fondo"
                value={editing.notesBase}
                onChange={(v) => setEditing({ ...editing, notesBase: v })}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Precio (MXN) — usado si un tamaño no tiene precio propio"
                value={String(editing.price)}
                type="number"
                onChange={(v) => setEditing({ ...editing, price: Number(v) || 0 })}
              />
              <Field
                label="Precio antes (MXN) — para mostrar descuento (opcional)"
                value={editing.comparePrice === null ? "" : String(editing.comparePrice)}
                type="number"
                onChange={(v) =>
                  setEditing({
                    ...editing,
                    comparePrice: v === "" ? null : Number(v) || 0,
                  })
                }
              />
            </div>

            <ImageField
              label="Imagen principal del producto"
              value={editing.image}
              onChange={(url) => setEditing({ ...editing, image: url })}
            />

            {/* Tamaños */}
            <div className="rounded-2xl border border-ink/10 bg-pearl-deep/30 p-4">
              <div className="flex items-center justify-between">
                <p className="kicker text-[9px] text-muted-foreground">
                  Tamaños disponibles (ml) y precio por tamaño
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...editing,
                      sizes: [...editing.sizes, { ml: 100, price: editing.price }],
                    })
                  }
                  className="focusable inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3.5 text-[12px] font-medium text-ink hover:border-gold hover:text-gold-deep"
                >
                  <Plus className="h-3.5 w-3.5" /> Agregar tamaño
                </button>
              </div>
              <div className="mt-3 space-y-3">
                {editing.sizes.map((s, idx) => (
                  <div
                    key={idx}
                    className="grid items-start gap-3 rounded-xl border border-ink/8 bg-white p-3 sm:grid-cols-[90px_1fr_110px_auto]"
                  >
                    <label className="block">
                      <span className="kicker mb-1 block text-[8.5px] text-muted-foreground">
                        ml
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={s.ml}
                        onChange={(e) => {
                          const sizes = [...editing.sizes];
                          sizes[idx] = { ...s, ml: Number(e.target.value) || 0 };
                          setEditing({ ...editing, sizes });
                        }}
                        className="focusable h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 text-[13px] text-ink focus:border-gold"
                      />
                    </label>
                    <label className="block">
                      <span className="kicker mb-1 block text-[8.5px] text-muted-foreground">
                        Etiqueta (opcional)
                      </span>
                      <input
                        value={s.label ?? ""}
                        onChange={(e) => {
                          const sizes = [...editing.sizes];
                          sizes[idx] = { ...s, label: e.target.value || undefined };
                          setEditing({ ...editing, sizes });
                        }}
                        placeholder="Ej. Viaje 30 ml"
                        className="focusable h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 text-[13px] text-ink focus:border-gold"
                      />
                    </label>
                    <label className="block">
                      <span className="kicker mb-1 block text-[8.5px] text-muted-foreground">
                        Precio (MXN)
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={s.price}
                        onChange={(e) => {
                          const sizes = [...editing.sizes];
                          sizes[idx] = { ...s, price: Number(e.target.value) || 0 };
                          setEditing({ ...editing, sizes });
                        }}
                        className="focusable h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 text-[13px] text-ink focus:border-gold"
                      />
                    </label>
                    <RemoveButton
                      onClick={() => {
                        if (editing.sizes.length === 1) {
                          toast.error("Debe existir al menos un tamaño");
                          return;
                        }
                        setEditing({
                          ...editing,
                          sizes: editing.sizes.filter((_, j) => j !== idx),
                        });
                      }}
                      label="Quitar tamaño"
                    />
                    <div className="sm:col-span-4">
                      <ImageField
                        label="Imagen alusiva a este tamaño (opcional — si no, se usa la general)"
                        value={s.image ?? ""}
                        onChange={(url) => {
                          const sizes = [...editing.sizes];
                          sizes[idx] = { ...s, image: url || undefined };
                          setEditing({ ...editing, sizes });
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Flags */}
            <div className="grid gap-3 sm:grid-cols-3">
              <ToggleField
                label="Producto activo"
                hint="Visible en la tienda"
                checked={editing.active}
                onChange={(v) => setEditing({ ...editing, active: v })}
              />
              <ToggleField
                label="Destacado"
                hint="Aparece en el carrusel del inicio"
                checked={editing.featured}
                onChange={(v) => setEditing({ ...editing, featured: v })}
              />
              <ToggleField
                label="Novedad"
                hint="Muestra la etiqueta Nuevo"
                checked={editing.isNew}
                onChange={(v) => setEditing({ ...editing, isNew: v })}
              />
            </div>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <SaveButton onClick={save} saving={saving} label={isNewProduct ? "Crear producto" : "Guardar producto"} />
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="focusable inline-flex h-11 items-center rounded-full border border-ink/15 bg-white px-5 text-[13px] font-medium text-ink hover:border-gold"
            >
              Cancelar
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
