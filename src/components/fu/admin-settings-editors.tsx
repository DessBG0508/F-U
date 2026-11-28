"use client";

import { Loader2, Landmark } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { SiteSettings } from "@/lib/settings";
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
import { RichTextEditor } from "./admin-richtext";
import { useRefreshSettings, useSettings } from "./settings-provider";

/* ============ Helpers ============ */

function useSettingsEditor() {
  const s = useSettings();
  const refresh = useRefreshSettings();
  /* El borrador se inicializa una sola vez por montaje de la pestaña;
     así el refresh tras guardar no borra ediciones pendientes de otras secciones. */
  const [draft, setDraft] = useState<SiteSettings>(s);
  const [saving, setSaving] = useState(false);

  const setSection = <K extends keyof SiteSettings>(
    key: K,
    value: Partial<SiteSettings[K]>
  ) => {
    setDraft((d) => ({
      ...d,
      [key]: { ...(d[key] as object), ...(value as object) } as SiteSettings[K],
    }));
  };

  const save = async (sections: (keyof SiteSettings)[], msg: string) => {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {};
      for (const k of sections) body[k] = draft[k];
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

  return { draft, setDraft, setSection, save, saving };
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

/* ============ Pestaña CONFIGURACIÓN ============ */

const SOCIAL_FIELDS: {
  key: keyof SiteSettings["social"];
  label: string;
  placeholder: string;
}[] = [
  { key: "instagram", label: "Instagram (URL o @usuario)", placeholder: "https://instagram.com/fuperfumes" },
  { key: "facebook", label: "Facebook (URL)", placeholder: "https://facebook.com/fuperfumes" },
  { key: "tiktok", label: "TikTok (URL)", placeholder: "https://tiktok.com/@fuperfumes" },
  { key: "twitter", label: "Twitter / X (URL)", placeholder: "https://x.com/fuperfumes" },
  { key: "pinterest", label: "Pinterest (URL)", placeholder: "https://pinterest.com/fuperfumes" },
  { key: "youtube", label: "YouTube (URL)", placeholder: "https://youtube.com/@fuperfumes" },
  { key: "whatsapp", label: "WhatsApp (URL de contacto)", placeholder: "https://wa.me/528007374072" },
];

const NEWSLETTER_FREQUENCIES = [
  { value: "instantanea", label: "Instantánea" },
  { value: "semanal", label: "Semanal" },
  { value: "diaria", label: "Diaria" },
  { value: "mensual", label: "Mensual" },
];

const TWITTER_CARDS = [
  { value: "summary", label: "Resumen" },
  { value: "summary_large_image", label: "Imagen grande" },
];

export function AdminConfigTab() {
  const { draft, setSection, save, saving } = useSettingsEditor();

  return (
    <div className="space-y-5">
      <EditorSection kicker="GENERAL" title="Marca de la tienda">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Nombre de la tienda"
            value={draft.general.storeName}
            onChange={(v) => setSection("general", { storeName: v })}
          />
          <Field
            label="Lema"
            value={draft.general.tagline}
            onChange={(v) => setSection("general", { tagline: v })}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <ImageField
            label="Logo"
            value={draft.general.logo}
            onChange={(url) => setSection("general", { logo: url })}
          />
          <ImageField
            label="Favicon"
            value={draft.general.favicon}
            onChange={(url) => setSection("general", { favicon: url })}
          />
        </div>
        <SaveButton
          onClick={() => save(["general"], "Marca actualizada")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="Presencia en línea" title="Redes sociales">
        <div className="grid gap-4 sm:grid-cols-2">
          {SOCIAL_FIELDS.map((f) => (
            <Field
              key={f.key}
              label={f.label}
              value={draft.social[f.key]}
              onChange={(v) => setSection("social", { [f.key]: v })}
              placeholder={f.placeholder}
            />
          ))}
        </div>
        <p className="text-[11.5px] text-muted-foreground">
          Las redes con contenido vacío no se muestran en el footer.
        </p>
        <SaveButton
          onClick={() => save(["social"], "Redes sociales actualizadas")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="Contacto y horarios" title="Contacto">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Correo de atención"
            value={draft.contact.email}
            onChange={(v) => setSection("contact", { email: v })}
          />
          <Field
            label="Teléfono"
            value={draft.contact.phone}
            onChange={(v) => setSection("contact", { phone: v })}
          />
          <Field
            label="WhatsApp (enlace wa.me)"
            value={draft.contact.whatsapp}
            onChange={(v) => setSection("contact", { whatsapp: v })}
            placeholder="https://wa.me/528007374072"
          />
        </div>
        <div className="space-y-3">
          {draft.contact.schedules.map((h, i) => (
            <div
              key={i}
              className="grid items-center gap-3 rounded-xl border border-ink/10 bg-pearl-deep/30 p-3 sm:grid-cols-[1.2fr_1fr_auto]"
            >
              <input
                value={h.days}
                onChange={(e) => {
                  const schedules = [...draft.contact.schedules];
                  schedules[i] = { ...h, days: e.target.value };
                  setSection("contact", { schedules });
                }}
                aria-label={`Días del horario ${i + 1}`}
                placeholder="Lunes a Sábado"
                className="focusable h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 text-[12.5px] text-ink focus:border-gold"
              />
              <input
                value={h.hours}
                onChange={(e) => {
                  const schedules = [...draft.contact.schedules];
                  schedules[i] = { ...h, hours: e.target.value };
                  setSection("contact", { schedules });
                }}
                aria-label={`Horas del horario ${i + 1}`}
                placeholder="de 9 am a 9 pm"
                className="focusable h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 text-[12.5px] text-ink focus:border-gold"
              />
              <RemoveButton
                onClick={() => {
                  if (draft.contact.schedules.length === 1) {
                    toast.error("Debe existir al menos un horario");
                    return;
                  }
                  setSection("contact", {
                    schedules: draft.contact.schedules.filter((_, j) => j !== i),
                  });
                }}
                label="Quitar horario"
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            setSection("contact", {
              schedules: [...draft.contact.schedules, { days: "", hours: "" }],
            })
          }
          className="focusable inline-flex h-10 items-center rounded-full border border-ink/15 bg-white px-4 text-[12.5px] font-medium text-ink hover:border-gold hover:text-gold-deep"
        >
          + Agregar horario
        </button>
        <SaveButton
          onClick={() => save(["contact"], "Contacto y horarios actualizados")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="NEWSLETTER" title="Boletín (newsletter)">
        <RichTextEditor
          label="Texto de invitación del footer"
          value={draft.newsletter.invitation}
          onChange={(html) => setSection("newsletter", { invitation: html })}
          minHeight={110}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Correo remitente de confirmación"
            value={draft.newsletter.confirmEmail}
            onChange={(v) => setSection("newsletter", { confirmEmail: v })}
            type="email"
          />
          <SelectField
            label="Frecuencia de envío"
            value={draft.newsletter.frequency}
            onChange={(v) => setSection("newsletter", { frequency: v })}
            options={NEWSLETTER_FREQUENCIES}
          />
        </div>
        <SaveButton
          onClick={() => save(["newsletter"], "Boletín actualizado")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="Pago al confirmar la reserva" title="Formas de pago">
        <div className="space-y-3">
          {draft.payments.methods.map((m, i) => (
            <div
              key={m.id ?? i}
              className="grid items-center gap-3 rounded-xl border border-ink/10 bg-pearl-deep/30 p-3 sm:grid-cols-[1fr_1.4fr_auto_auto]"
            >
              <input
                value={m.label}
                onChange={(e) => {
                  const methods = [...draft.payments.methods];
                  methods[i] = { ...m, label: e.target.value.toUpperCase() };
                  setSection("payments", { methods });
                }}
                aria-label={`Nombre del método ${i + 1}`}
                className="focusable h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 font-mono text-[12px] font-semibold text-ink focus:border-gold"
              />
              <input
                value={m.hint}
                onChange={(e) => {
                  const methods = [...draft.payments.methods];
                  methods[i] = { ...m, hint: e.target.value };
                  setSection("payments", { methods });
                }}
                aria-label={`Descripción del método ${i + 1}`}
                placeholder="Descripción corta"
                className="focusable h-10 w-full rounded-lg border border-ink/15 bg-white px-2.5 text-[12px] text-ink focus:border-gold"
              />
              <ToggleField
                label="Activa"
                checked={m.active}
                onChange={(v) => {
                  const methods = [...draft.payments.methods];
                  methods[i] = { ...m, active: v };
                  setSection("payments", { methods });
                }}
              />
              <RemoveButton
                onClick={() => {
                  if (draft.payments.methods.length === 1) {
                    toast.error("Debe existir al menos una forma de pago");
                    return;
                  }
                  setSection("payments", {
                    methods: draft.payments.methods.filter((_, j) => j !== i),
                  });
                }}
                label="Quitar método"
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            const id = `metodo-${Date.now().toString().slice(-4)}`;
            setSection("payments", {
              methods: [
                ...draft.payments.methods,
                { id, label: "NUEVO", hint: "", active: true },
              ],
            });
          }}
          className="focusable inline-flex h-10 items-center rounded-full border border-ink/15 bg-white px-4 text-[12.5px] font-medium text-ink hover:border-gold hover:text-gold-deep"
        >
          + Agregar forma de pago
        </button>
        <SaveButton
          onClick={() => save(["payments"], "Formas de pago actualizadas")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="Para pagos por transferencia" title="Datos bancarios">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Banco"
            value={draft.payments.bank.bank}
            onChange={(v) => setSection("payments", { bank: { ...draft.payments.bank, bank: v } })}
            placeholder="Ej. BBVA"
          />
          <Field
            label="Titular de la cuenta"
            value={draft.payments.bank.holder}
            onChange={(v) => setSection("payments", { bank: { ...draft.payments.bank, holder: v } })}
          />
          <Field
            label="Número de cuenta"
            value={draft.payments.bank.account}
            onChange={(v) => setSection("payments", { bank: { ...draft.payments.bank, account: v } })}
          />
          <Field
            label="CLABE interbancaria"
            value={draft.payments.bank.clabe}
            onChange={(v) => setSection("payments", { bank: { ...draft.payments.bank, clabe: v } })}
          />
          <TextAreaField
            label="Instrucciones para el cliente"
            value={draft.payments.bank.instructions}
            onChange={(v) => setSection("payments", { bank: { ...draft.payments.bank, instructions: v } })}
            className="sm:col-span-2"
          />
        </div>
        <p className="flex items-center gap-2 rounded-xl border border-gold/35 bg-gold-soft/20 px-3.5 py-2.5 text-[11.5px] text-ink/80">
          <Landmark className="h-4 w-4 shrink-0 text-gold-deep" />
          Estos datos se muestran al cliente cuando elige transferencia en el
          checkout.
        </p>
        <SaveButton
          onClick={() => save(["payments"], "Datos bancarios actualizados")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="SEO" title="SEO">
        <Field
          label="Meta título"
          value={draft.seo.metaTitle}
          onChange={(v) => setSection("seo", { metaTitle: v })}
        />
        <TextAreaField
          label="Meta descripción"
          value={draft.seo.metaDescription}
          onChange={(v) => setSection("seo", { metaDescription: v })}
          rows={2}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <ImageField
            label="Imagen OpenGraph"
            value={draft.seo.ogImage}
            onChange={(url) => setSection("seo", { ogImage: url })}
          />
          <SelectField
            label="Tarjeta de Twitter"
            value={draft.seo.twitterCard}
            onChange={(v) => setSection("seo", { twitterCard: v })}
            options={TWITTER_CARDS}
          />
        </div>
        <SaveButton
          onClick={() => save(["seo"], "SEO actualizado")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="LEGAL" title="Datos fiscales (legal)">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="RFC"
            value={draft.legal.rfc}
            onChange={(v) => setSection("legal", { rfc: v })}
          />
          <Field
            label="Razón social"
            value={draft.legal.razonSocial}
            onChange={(v) => setSection("legal", { razonSocial: v })}
          />
          <Field
            label="Domicilio fiscal"
            value={draft.legal.domicilioFiscal}
            onChange={(v) => setSection("legal", { domicilioFiscal: v })}
            className="sm:col-span-2"
          />
        </div>
        <SaveButton
          onClick={() => save(["legal"], "Datos fiscales actualizados")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="FOOTER" title="Textos del pie de página">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextAreaField
            label="Frase de marca"
            value={draft.footer.brandPhrase}
            onChange={(v) => setSection("footer", { brandPhrase: v })}
          />
          <TextAreaField
            label="Texto del boletín"
            value={draft.footer.newsletterNote}
            onChange={(v) => setSection("footer", { newsletterNote: v })}
          />
          <Field
            label="Nota de recogida"
            value={draft.footer.pickupNote}
            onChange={(v) => setSection("footer", { pickupNote: v })}
          />
          <Field
            label="Lugar de recogida"
            value={draft.footer.pickupPlace}
            onChange={(v) => setSection("footer", { pickupPlace: v })}
          />
        </div>
        <SaveButton
          onClick={() => save(["footer"], "Footer actualizado")}
          saving={saving}
        />
      </EditorSection>

      <EditorSection kicker="Detalle de producto" title="Imágenes por tamaño de botella">
        <div className="grid gap-4 sm:grid-cols-3">
          <ImageField
            label="Formato pequeño (hasta 35 ml)"
            value={draft.sizeImages.small}
            onChange={(url) => setSection("sizeImages", { small: url })}
          />
          <ImageField
            label="Formato mediano (36–60 ml)"
            value={draft.sizeImages.medium}
            onChange={(url) => setSection("sizeImages", { medium: url })}
          />
          <ImageField
            label="Formato grande (más de 60 ml)"
            value={draft.sizeImages.large}
            onChange={(url) => setSection("sizeImages", { large: url })}
          />
        </div>
        <p className="text-[11.5px] text-muted-foreground">
          Al elegir un tamaño en el detalle del producto, se muestra la imagen
          alusiva a ese formato. Puedes sobrescribir la imagen por producto y
          por tamaño en la pestaña Productos.
        </p>
        <SaveButton
          onClick={() => save(["sizeImages"], "Imágenes de tamaños actualizadas")}
          saving={saving}
        />
      </EditorSection>
    </div>
  );
}

/* Loader exportado por si se necesita */
export function AdminTabLoader() {
  return (
    <div className="flex min-h-[200px] items-center justify-center">
      <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
    </div>
  );
}
