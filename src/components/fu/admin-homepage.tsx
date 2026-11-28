"use client";

import {
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  DndContext,
  useSensor,
  useSensors,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Eye,
  GripVertical,
  Lock,
  Monitor,
  Pencil,
  Plus,
  Smartphone,
  Tablet,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import {
  HOME_SECTIONS_CATALOG,
  type HeroSlide,
  type HeroStats,
  type HomeSectionConfig,
  type SiteSettings,
} from "@/lib/settings";
import { cn } from "@/lib/utils";
import {
  Field,
  ImageField,
  LinesField,
  RemoveButton,
  SaveButton,
  TextAreaField,
  ToggleField,
} from "./admin-fields";
import { RichTextEditor } from "./admin-richtext";
import { FeaturedCarousel } from "./featured-carousel";
import { Hero } from "./hero";
import { Marquee } from "./marquee";
import { CategoryCards } from "./category-cards";
import {
  BannerMedioSection,
  NovedadesSection,
  OfertasSection,
} from "./storefront";
import {
  PreviewSettingsProvider,
  useRefreshSettings,
  useSettings,
} from "./settings-provider";
import type { Product } from "@/lib/types";

/* ============ Helpers locales ============ */

function useHomeEditor() {
  const s = useSettings();
  const refresh = useRefreshSettings();
  /* El borrador se inicializa una sola vez por montaje de la pestaña;
     así el refresh tras guardar no borra ediciones pendientes. */
  const [draft, setDraft] = useState<SiteSettings>(s);
  const [saving, setSaving] = useState(false);

  const save = async (sections: string[], msg: string) => {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {};
      for (const k of sections) body[k] = draft[k as keyof SiteSettings];
      const res = await apiFetch("/api/admin/settings", {
        method: "PUT",
        body,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      await refresh();
      toast.success(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  return { draft, setDraft, save, saving };
}

function EditorSection({
  title,
  kicker,
  children,
  className,
}: {
  title: string;
  kicker?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-[1.75rem] border border-ink/8 bg-white/85 p-5 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.3)] backdrop-blur",
        className
      )}
    >
      {kicker && (
        <p className="kicker text-[9px] text-muted-foreground">{kicker}</p>
      )}
      <h3 className="font-serif text-lg font-semibold text-ink">{title}</h3>
      <div className="mt-4 space-y-4">{children}</div>
    </div>
  );
}

function DragHandle({
  listeners,
  attributes,
}: {
  listeners: DraggableSyntheticListeners;
  attributes: DraggableAttributes;
}) {
  return (
    <button
      type="button"
      aria-label="Reordenar"
      {...attributes}
      {...listeners}
      className="focusable flex h-9 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-full border border-ink/12 bg-white text-ink/50 transition-colors hover:border-gold hover:text-gold-deep active:cursor-grabbing"
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
}

/* ============ a) Fila de sección del inicio ============ */

function SortableSectionRow({
  section,
  readOnly,
  onToggle,
}: {
  section: HomeSectionConfig;
  readOnly: boolean;
  onToggle: (id: HomeSectionConfig["id"], visible: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: section.id, disabled: readOnly });
  const meta = HOME_SECTIONS_CATALOG.find((c) => c.id === section.id);

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        "flex items-center gap-3 rounded-2xl border border-ink/10 bg-pearl-deep/40 p-3",
        isDragging && "z-20 border-gold/60 shadow-[0_18px_40px_-18px_rgba(42,31,38,0.45)]"
      )}
    >
      <DragHandle listeners={listeners} attributes={attributes} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-ink">
          {meta?.label ?? section.id}
        </p>
        <p className="text-[10.5px] text-muted-foreground">
          {meta?.description ?? "Sección del inicio"}
        </p>
      </div>
      <div className="w-32 shrink-0 sm:w-36">
        <ToggleField
          label="Visible"
          checked={section.visible}
          onChange={(v) => onToggle(section.id, v)}
          hint={section.visible ? "Se muestra" : "Oculta"}
        />
      </div>
    </div>
  );
}

/* ============ b) Tarjeta de slide del hero ============ */

function SortableSlideCard({
  slide,
  index,
  readOnly,
  onChange,
  onStat,
  onRemove,
}: {
  slide: HeroSlide;
  index: number;
  readOnly: boolean;
  onChange: (patch: Partial<HeroSlide>) => void;
  onStat: (statIndex: number, patch: Partial<HeroStats>) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: slide.id, disabled: readOnly });
  const stats = [0, 1, 2].map((i) => slide.stats[i] ?? { n: "", l: "" });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        "rounded-2xl border border-ink/10 bg-pearl-deep/40 p-4",
        isDragging && "z-20 border-gold/60 shadow-[0_18px_40px_-18px_rgba(42,31,38,0.45)]"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <DragHandle listeners={listeners} attributes={attributes} />
          <span className="rounded-full bg-gold-gradient px-3 py-1 text-[11px] font-semibold text-ink">
            Slide {index + 1}
          </span>
        </div>
        <RemoveButton onClick={onRemove} label={`Quitar slide ${index + 1}`} />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field
          label="Etiqueta superior"
          value={slide.badge}
          onChange={(v) => onChange({ badge: v })}
        />
        <Field
          label="Texto del botón"
          value={slide.ctaLabel}
          onChange={(v) => onChange({ ctaLabel: v })}
        />
        <Field
          label="Título — línea 1"
          value={slide.titleTop}
          onChange={(v) => onChange({ titleTop: v })}
        />
        <Field
          label="Título — palabra dorada"
          value={slide.titleHighlight}
          onChange={(v) => onChange({ titleHighlight: v })}
        />
        <Field
          label="Título — línea 2 (cursiva)"
          value={slide.titleBottom}
          onChange={(v) => onChange({ titleBottom: v })}
          className="sm:col-span-2"
        />
        <TextAreaField
          label="Descripción del slide"
          value={slide.description}
          onChange={(v) => onChange({ description: v })}
          className="sm:col-span-2"
        />
        <Field
          label="Enlace del botón"
          value={slide.ctaHref}
          onChange={(v) => onChange({ ctaHref: v })}
          placeholder="#categorias o /mujer"
        />
        <ImageField
          label="Imagen del slide (botella)"
          value={slide.image}
          onChange={(url) => onChange({ image: url })}
        />
      </div>

      <div className="mt-4">
        <p className="kicker mb-2 text-[9px] text-muted-foreground">
          Cifras del slide (3)
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {stats.map((st, i) => (
            <div
              key={i}
              className="rounded-xl border border-ink/10 bg-white/70 p-3"
            >
              <input
                value={st.n}
                onChange={(e) => onStat(i, { n: e.target.value })}
                aria-label={`Slide ${index + 1} · cifra ${i + 1} — valor`}
                placeholder="17"
                className="focusable mb-2 h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 text-[14px] font-serif font-semibold text-gold-deep focus:border-gold"
              />
              <input
                value={st.l}
                onChange={(e) => onStat(i, { l: e.target.value })}
                aria-label={`Slide ${index + 1} · cifra ${i + 1} — etiqueta`}
                placeholder="Fragancias exclusivas"
                className="focusable h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 text-[12px] text-ink focus:border-gold"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============ f) Vista previa en vivo ============ */

const PREVIEW_MODES = [
  { id: "editar", label: "Editar", icon: Pencil },
  { id: "preview", label: "Vista previa", icon: Eye },
] as const;

const PREVIEW_DEVICES = [
  { id: "movil", label: "Móvil 390px", icon: Smartphone, maxWidth: "390px" },
  { id: "tablet", label: "Tablet 768px", icon: Tablet, maxWidth: "768px" },
  { id: "completo", label: "Completo", icon: Monitor, maxWidth: "100%" },
] as const;

type PreviewMode = (typeof PREVIEW_MODES)[number]["id"];
type PreviewDevice = (typeof PREVIEW_DEVICES)[number]["id"];

function PreviewHome({
  sections,
  products,
}: {
  sections: HomeSectionConfig[];
  products: Product[];
}) {
  return (
    <>
      {sections
        .filter((s) => s.visible)
        .map((s) => {
          switch (s.id) {
            case "hero":
              return <Hero key={s.id} />;
            case "marquee":
              return <Marquee key={s.id} />;
            case "destacados":
              return (
                <FeaturedCarousel
                  key={s.id}
                  products={products}
                  onSelect={() => {}}
                />
              );
            case "categorias":
              return <CategoryCards key={s.id} />;
            case "banner_medio":
              return <BannerMedioSection key={s.id} />;
            case "novedades":
              return <NovedadesSection key={s.id} products={products} />;
            case "ofertas":
              return <OfertasSection key={s.id} products={products} />;
            default:
              return null;
          }
        })}
    </>
  );
}

/* ============ Pestaña EDITOR DEL INICIO ============ */

export function AdminHomeTab({ canUpdate }: { canUpdate: boolean }) {
  const { draft, setDraft, save, saving } = useHomeEditor();
  const readOnly = !canUpdate;

  /* Sensores dnd-kit: puntero + teclado (accesibilidad de reordenado). */
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /* Secciones que falten en el borrador (edge) → se añaden al final, visibles. */
  useEffect(() => {
    setDraft((d) => {
      const ids = new Set(d.homepage.sections.map((x) => x.id));
      const missing = HOME_SECTIONS_CATALOG.filter((c) => !ids.has(c.id)).map(
        (c) => ({ id: c.id, visible: true })
      );
      return missing.length === 0
        ? d
        : { ...d, homepage: { sections: [...d.homepage.sections, ...missing] } };
    });
  }, []);

  /* --- Vista previa --- */
  const [mode, setMode] = useState<PreviewMode>("editar");
  const [device, setDevice] = useState<PreviewDevice>("completo");
  const [previewProducts, setPreviewProducts] = useState<Product[]>([]);

  useEffect(() => {
    fetch("/api/products")
      .then((r) => r.json())
      .then((j: { products?: Product[] }) => setPreviewProducts(j.products ?? []))
      .catch(() => {});
  }, []);

  const maxWidth =
    PREVIEW_DEVICES.find((d) => d.id === device)?.maxWidth ?? "100%";

  /* --- Mutaciones del borrador --- */
  const toggleSection = (id: HomeSectionConfig["id"], visible: boolean) =>
    setDraft((d) => ({
      ...d,
      homepage: {
        sections: d.homepage.sections.map((s) =>
          s.id === id ? { ...s, visible } : s
        ),
      },
    }));

  const onSectionsDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setDraft((d) => {
      const oldIndex = d.homepage.sections.findIndex((s) => s.id === active.id);
      const newIndex = d.homepage.sections.findIndex((s) => s.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return d;
      return {
        ...d,
        homepage: {
          sections: arrayMove(d.homepage.sections, oldIndex, newIndex),
        },
      };
    });
  };

  const updateSlide = (index: number, patch: Partial<HeroSlide>) =>
    setDraft((d) => {
      const slides = [...d.hero.slides];
      if (!slides[index]) return d;
      slides[index] = { ...slides[index], ...patch };
      return { ...d, hero: { ...d.hero, slides } };
    });

  const updateSlideStat = (index: number, statIndex: number, patch: Partial<HeroStats>) =>
    setDraft((d) => {
      const slides = [...d.hero.slides];
      if (!slides[index]) return d;
      const stats: HeroStats[] = slides[index].stats.map((s) => ({ ...s }));
      while (stats.length < 3) stats.push({ n: "", l: "" });
      stats[statIndex] = { ...(stats[statIndex] ?? { n: "", l: "" }), ...patch };
      slides[index] = { ...slides[index], stats: stats.slice(0, 3) };
      return { ...d, hero: { ...d.hero, slides } };
    });

  const addSlide = () =>
    setDraft((d) => ({
      ...d,
      hero: {
        ...d.hero,
        slides: [
          ...d.hero.slides,
          {
            id: `slide-${Date.now().toString(36)}`,
            badge: "",
            titleTop: "Nuevo título",
            titleHighlight: "destacado.",
            titleBottom: "",
            description: "",
            ctaLabel: "Ver más",
            ctaHref: "#categorias",
            image: "",
            stats: [
              { n: "", l: "" },
              { n: "", l: "" },
              { n: "", l: "" },
            ],
          },
        ],
      },
    }));

  const removeSlide = (index: number) => {
    if (draft.hero.slides.length <= 1) {
      toast.error("Debe existir al menos un slide");
      return;
    }
    setDraft((d) => ({
      ...d,
      hero: { ...d.hero, slides: d.hero.slides.filter((_, j) => j !== index) },
    }));
  };

  const onSlidesDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setDraft((d) => {
      const ids = d.hero.slides.map((s) => s.id);
      const oldIndex = ids.indexOf(String(active.id));
      const newIndex = ids.indexOf(String(over.id));
      if (oldIndex < 0 || newIndex < 0) return d;
      return {
        ...d,
        hero: { ...d.hero, slides: arrayMove(d.hero.slides, oldIndex, newIndex) },
      };
    });
  };

  return (
    <div className="space-y-5">
      {!canUpdate && (
        <p className="flex items-center gap-2 rounded-xl border border-gold/35 bg-gold-soft/20 px-3.5 py-2.5 text-[11.5px] text-ink/80">
          <Lock className="h-4 w-4 shrink-0 text-gold-deep" />
          Solo lectura: requiere permiso settings:update
        </p>
      )}

      <div
        aria-disabled={readOnly}
        className={cn(readOnly && "pointer-events-none select-none opacity-60")}
      >
        {/* a) Orden y visibilidad de secciones */}
        <EditorSection kicker="Estructura de la portada" title="Orden y visibilidad de secciones">
          <p className="text-[11.5px] text-muted-foreground">
            Arrastra las filas para reordenar el inicio y decide qué secciones
            se muestran. Los cambios se aplican al guardar.
          </p>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onSectionsDragEnd}
          >
            <SortableContext
              items={draft.homepage.sections.map((s) => s.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2.5">
                {draft.homepage.sections.map((s) => (
                  <SortableSectionRow
                    key={s.id}
                    section={s}
                    readOnly={readOnly}
                    onToggle={toggleSection}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          <SaveButton
            onClick={() => save(["homepage"], "Orden de secciones guardado")}
            saving={saving}
            label="Guardar orden"
          />
        </EditorSection>

        {/* b) Slides del hero */}
        <EditorSection kicker="Carrusel de portada" title="Slides del hero (carrusel)">
          <p className="text-[11.5px] text-muted-foreground">
            El primer slide es el principal; los banners programados de posición
            HERO aparecen antes.
          </p>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onSlidesDragEnd}
          >
            <SortableContext
              items={draft.hero.slides.map((s) => s.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-4">
                {draft.hero.slides.map((slide, i) => (
                  <SortableSlideCard
                    key={slide.id}
                    slide={slide}
                    index={i}
                    readOnly={readOnly}
                    onChange={(patch) => updateSlide(i, patch)}
                    onStat={(statIndex, patch) => updateSlideStat(i, statIndex, patch)}
                    onRemove={() => removeSlide(i)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={addSlide}
              className="focusable inline-flex h-10 items-center gap-2 rounded-full border border-ink/15 bg-white px-4 text-[12.5px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
            >
              <Plus className="h-4 w-4" /> Agregar slide
            </button>
            <SaveButton
              onClick={() => save(["hero"], "Slides del hero guardados")}
              saving={saving}
            />
          </div>
        </EditorSection>

        {/* c) Marquesina */}
        <EditorSection kicker="Frases deslizantes bajo el hero" title="Marquesina">
          <LinesField
            label="Frases (una por línea)"
            items={draft.marquee}
            onChange={(items) => setDraft((d) => ({ ...d, marquee: items }))}
            hint="Reserva por encargo"
          />
          <SaveButton
            onClick={() => save(["marquee"], "Marquesina actualizada")}
            saving={saving}
          />
        </EditorSection>

        {/* d) Destacados */}
        <EditorSection kicker="Sección de carrusel" title="Destacados">
          <Field
            label="Título"
            value={draft.featured.title}
            onChange={(v) =>
              setDraft((d) => ({ ...d, featured: { ...d.featured, title: v } }))
            }
          />
          <RichTextEditor
            label="Subtítulo"
            value={draft.featured.sub}
            onChange={(html) =>
              setDraft((d) => ({ ...d, featured: { ...d.featured, sub: html } }))
            }
            minHeight={100}
          />
          <p className="text-[11.5px] text-muted-foreground">
            Los productos que aparecen aquí se eligen en la pestaña{" "}
            <strong>Productos</strong> con el botón de estrella (Destacado).
          </p>
          <SaveButton
            onClick={() => save(["featured"], "Destacados actualizados")}
            saving={saving}
          />
        </EditorSection>

        {/* e) Colecciones */}
        <EditorSection kicker="Tarjetas de colección" title="Colecciones">
          <Field
            label="Título"
            value={draft.collections.title}
            onChange={(v) =>
              setDraft((d) => ({
                ...d,
                collections: { ...d.collections, title: v },
              }))
            }
          />
          <RichTextEditor
            label="Subtítulo"
            value={draft.collections.sub}
            onChange={(html) =>
              setDraft((d) => ({
                ...d,
                collections: { ...d.collections, sub: html },
              }))
            }
            minHeight={100}
          />
          <SaveButton
            onClick={() => save(["collections"], "Colecciones actualizadas")}
            saving={saving}
          />
        </EditorSection>

        {/* f) Vista previa en vivo */}
        <EditorSection kicker="Publicación segura" title="Vista previa en vivo">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Modo del editor"
              className="flex rounded-full border border-ink/15 bg-white p-1"
            >
              {PREVIEW_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={cn(
                    "focusable inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium transition-colors",
                    mode === m.id
                      ? "bg-ink text-pearl"
                      : "text-ink/70 hover:text-gold-deep"
                  )}
                >
                  <m.icon className="h-3.5 w-3.5" /> {m.label}
                </button>
              ))}
            </div>
            {mode === "preview" && (
              <div
                role="group"
                aria-label="Ancho de la vista previa"
                className="flex rounded-full border border-ink/15 bg-white p-1"
              >
                {PREVIEW_DEVICES.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={device === d.id}
                    onClick={() => setDevice(d.id)}
                    className={cn(
                      "focusable inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium transition-colors",
                      device === d.id
                        ? "bg-gold-gradient text-ink"
                        : "text-ink/70 hover:text-gold-deep"
                    )}
                  >
                    <d.icon className="h-3.5 w-3.5" /> {d.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {mode === "preview" ? (
            <div className="space-y-2">
              <p className="text-[11.5px] text-muted-foreground">
                Así se verá el inicio con este borrador.
              </p>
              <div className="fu-scroll max-h-[720px] overflow-y-auto rounded-[2rem] border border-ink/10 bg-pearl-deep/30 p-3 sm:p-4">
                <PreviewSettingsProvider settings={draft}>
                  <div
                    style={{ maxWidth }}
                    className="mx-auto overflow-hidden rounded-[2rem] border border-ink/10 bg-white shadow-inner"
                  >
                    <PreviewHome
                      sections={draft.homepage.sections}
                      products={previewProducts}
                    />
                  </div>
                </PreviewSettingsProvider>
              </div>
              <p className="text-[11px] text-muted-foreground">
                La vista previa renderiza las secciones reales de la tienda con
                este borrador sin publicar nada.
              </p>
            </div>
          ) : (
            <p className="text-[11.5px] text-muted-foreground">
              Abre la vista previa para comprobar el borrador (orden de
              secciones, slides y textos) antes de publicar los cambios.
            </p>
          )}
        </EditorSection>
      </div>
    </div>
  );
}
