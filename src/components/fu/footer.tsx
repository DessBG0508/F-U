"use client";

import {
  ArrowRight,
  Clock,
  Facebook,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Music2,
  Phone,
  Twitter,
  Youtube,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { apiFetch, botFields } from "@/lib/api-client";
import { FuLogo, FuWordmark } from "./fu-logo";
import { TurnstileWidget } from "./turnstile";
import { RichText } from "./rich-text";
import { useSettings } from "./settings-provider";

/** Glifo de Pinterest (no existe en lucide) — "P" estilizada 24×24. */
function PinterestIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <path d="M12 2C6.48 2 2 6.48 2 12c0 4.24 2.64 7.87 6.36 9.33-.09-.79-.17-2.01.03-2.87.19-.78 1.2-4.97 1.2-4.97s-.31-.62-.31-1.53c0-1.43.83-2.5 1.86-2.5.88 0 1.3.66 1.3 1.45 0 .88-.56 2.2-.85 3.42-.24 1.03.52 1.87 1.54 1.87 1.85 0 3.27-1.95 3.27-4.77 0-2.49-1.79-4.23-4.35-4.23-2.96 0-4.7 2.22-4.7 4.52 0 .9.35 1.86.78 2.38.09.1.1.19.07.3-.08.33-.25 1.03-.28 1.18-.05.19-.16.23-.37.14-1.38-.64-2.24-2.65-2.24-4.27 0-3.47 2.52-6.66 7.27-6.66 3.82 0 6.79 2.72 6.79 6.36 0 3.8-2.39 6.85-5.71 6.85-1.12 0-2.17-.58-2.53-1.26l-.69 2.62c-.25.96-.92 2.16-1.37 2.89.99.31 2.04.48 3.13.48 5.52 0 10-4.48 10-10S17.52 2 12 2z" />
    </svg>
  );
}

const COLECCIONES = [
  { href: "/mujer", label: "Mujer" },
  { href: "/hombre", label: "Hombre" },
  { href: "/unisex", label: "Unisex" },
  { href: "/kits", label: "Kits & Descuentos" },
  { href: "/novedades", label: "Novedades" },
];

const ATENCION = [
  { href: "/pedidos", label: "Consulta tu pedido" },
  { href: "/legal/preguntas-frecuentes", label: "Preguntas frecuentes" },
  { href: "/legal/envios", label: "Entrega & Recogida" },
  { href: "/legal/terminos", label: "Términos & Condiciones" },
  { href: "/legal/facturacion", label: "Facturación" },
  { href: "/cuenta", label: "Mi cuenta" },
];

const ACERCA = [
  { href: "/legal/acerca-de-nosotros", label: "Acerca de F&U" },
  { href: "/legal/privacidad", label: "Aviso de Privacidad" },
  { href: "/legal/cookies", label: "Política de Cookies" },
  { href: "/legal/oportunidades-laborales", label: "Oportunidades Laborales" },
  { href: "/legal/mapa-del-sitio", label: "Mapa del sitio" },
];

export function Footer() {
  const s = useSettings();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [hp, setHp] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const startedAt = useRef(Date.now());

  const metodosActivos = s.payments.methods.filter((m) => m.active);

  const socialLinks = [
    { icon: Instagram, label: "Instagram", href: s.social.instagram },
    { icon: Facebook, label: "Facebook", href: s.social.facebook },
    { icon: Music2, label: "TikTok", href: s.social.tiktok },
    { icon: Twitter, label: "X (Twitter)", href: s.social.twitter },
    { icon: PinterestIcon, label: "Pinterest", href: s.social.pinterest },
    { icon: Youtube, label: "YouTube", href: s.social.youtube },
  ].filter((n) => n.href.trim().length > 0);

  const horarios =
    s.contact.schedules.length > 0
      ? s.contact.schedules
      : [
          {
            days: s.contact.scheduleDays,
            hours: s.contact.scheduleHours,
          },
        ];

  const freqHint =
    s.newsletter.frequency && s.newsletter.frequency !== "instantánea"
      ? ` Envíos ${
          s.newsletter.frequency === "diaria"
            ? "diarios"
            : s.newsletter.frequency === "mensual"
              ? "mensuales"
              : "semanales"
        }.`
      : "";

  const legalParts = [
    s.legal.razonSocial,
    s.legal.rfc ? `RFC: ${s.legal.rfc}` : "",
    s.legal.domicilioFiscal,
  ].filter((t) => t.trim().length > 0);

  const subscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast.error("Ingresa tu nombre");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("Ingresa un correo electrónico válido");
      return;
    }
    setSending(true);
    try {
      const res = await apiFetch("/api/newsletter", {
        method: "POST",
        body: {
          name: name.trim(),
          email: email.trim(),
          ...botFields(hp, startedAt.current),
          turnstileToken,
        },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Error");
      setSubscribed(true);
      toast.success("¡Bienvenido al círculo F&U!", {
        description: "Recibirás nuestro boletín y promociones.",
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo suscribir"
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <footer className="mt-auto border-t border-ink/10 bg-pearl-deep/60">
      {/* ---------- Boletín ---------- */}
      <div className="border-b border-ink/8 bg-gradient-to-r from-gold-soft/40 via-white to-silver-soft/40">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16 lg:px-8">
          <div>
            <p className="kicker text-[9px] text-gold-deep">
              Círculo F&U
            </p>
            <h2 className="mt-3 font-serif text-3xl font-semibold leading-tight text-ink md:text-4xl">
              Suscríbete y recibe nuestro{" "}
              <em className="text-gold-gradient not-italic">boletín</em> y
              promociones
            </h2>
            <RichText
              html={s.newsletter.invitation || s.footer.newsletterNote}
              className="mt-3 max-w-lg text-[13px] text-muted-foreground"
            />
            <p className="mt-4 text-[11.5px] leading-relaxed text-muted-foreground">
              ¿Quieres entender cómo trata F&U tus datos personales? Accede a
              nuestro{" "}
              <Link
                href="/legal/privacidad"
                className="font-medium text-gold-deep underline underline-offset-4 hover:text-gold"
              >
                Aviso de Privacidad
              </Link>
              .
            </p>
          </div>

          {subscribed ? (
            <div className="flex flex-col items-center justify-center rounded-[2rem] border border-gold/35 bg-white/80 px-8 py-10 text-center shadow-sm">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft/60 font-serif text-2xl text-gold-deep">
                ✓
              </span>
              <p className="mt-4 font-serif text-2xl italic text-ink">
                Te has unido al círculo
              </p>
              <p className="mt-2 max-w-[280px] text-[12.5px] text-muted-foreground">
                Te avisaremos de lanzamientos, promociones y piezas de edición
                limitada.
              </p>
            </div>
          ) : (
            <form
              onSubmit={subscribe}
              className="rounded-[2rem] border border-ink/8 bg-white/80 p-5 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur sm:p-6"
            >
              {/* Honeypot anti-bot */}
              <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
                <label>
                  Sitio web (no llenar)
                  <input
                    tabIndex={-1}
                    autoComplete="off"
                    value={hp}
                    onChange={(e) => setHp(e.target.value)}
                  />
                </label>
              </div>
              <div className="space-y-3">
                <label className="block">
                  <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                    Ingresa nombre
                  </span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nombre completo"
                    aria-label="Nombre completo"
                    className="focusable h-12 w-full rounded-full border border-ink/15 bg-white px-5 text-[14px] text-ink placeholder:text-muted-foreground/70 focus:border-gold"
                  />
                </label>
                <label className="block">
                  <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                    Ingresa correo electrónico
                  </span>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tucorreo@ejemplo.com"
                    type="email"
                    aria-label="Correo electrónico"
                    className="focusable h-12 w-full rounded-full border border-ink/15 bg-white px-5 text-[14px] text-ink placeholder:text-muted-foreground/70 focus:border-gold"
                  />
                </label>
              </div>
              <TurnstileWidget onToken={setTurnstileToken} />
              <button
                type="submit"
                disabled={sending}
                className="focusable bg-gold-gradient group mt-4 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
              >
                {sending ? "Suscribiendo…" : "Suscribirme"}
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </button>
              <p className="mt-3 text-center text-[10.5px] leading-relaxed text-muted-foreground">
                Al suscribirte aceptas recibir comunicaciones de F&U Perfumes.
                Puedes darte de baja en cualquier momento.{freqHint}
              </p>
            </form>
          )}
        </div>
      </div>

      {/* ---------- Columnas ---------- */}
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.25fr_1fr_1fr_1fr]">
          {/* Marca + ayuda */}
          <div>
            {s.general.logo ? (
              <Image
                src={s.general.logo}
                alt={s.general.storeName}
                width={140}
                height={44}
                unoptimized
                className="h-11 w-auto object-contain"
              />
            ) : (
              <div>
                {/* Marca oficial: emblema + monograma de letras, siempre en
                 * dorado (el cambio por sección es solo de la navbar). */}
                <span className="flex items-center gap-3">
                  <FuLogo
                    title={s.general.storeName}
                    className="h-14 w-16 bg-gold-gradient"
                  />
                  <FuWordmark className="h-12 w-13 bg-gold-gradient" />
                </span>
                <p className="kicker mt-1 text-[8.5px] text-muted-foreground">
                  Perfumes
                </p>
              </div>
            )}
            <p className="mt-4 max-w-[260px] font-serif text-[15px] italic leading-relaxed text-ink/75">
              {s.footer.brandPhrase}
            </p>

            <p className="kicker mt-7 text-[9px] text-muted-foreground">
              ¿Necesitas ayuda?
            </p>
            <ul className="mt-3 space-y-3 text-[13px] text-ink/75">
              <li className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-gold-deep" />
                <a
                  href={`mailto:${s.contact.email}`}
                  className="transition-colors hover:text-gold-deep"
                >
                  {s.contact.email}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-gold-deep" />
                <a
                  href={`tel:${s.contact.phone.replace(/[^\d+]/g, "")}`}
                  className="transition-colors hover:text-gold-deep"
                >
                  {s.contact.phone}
                </a>
              </li>
              {s.contact.whatsapp.trim().length > 0 && (
                <li className="flex items-center gap-2.5">
                  <MessageCircle className="h-4 w-4 shrink-0 text-gold-deep" />
                  <a
                    href={s.contact.whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-gold-deep"
                  >
                    WhatsApp
                  </a>
                </li>
              )}
              {horarios.map((h, i) => (
                <li
                  key={`${h.days}-${h.hours}-${i}`}
                  className="flex items-start gap-2.5"
                >
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" />
                  <span>
                    {h.days}
                    <br />
                    {h.hours}
                  </span>
                </li>
              ))}
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" />
                <span>
                  {s.footer.pickupNote}
                  <br />
                  <span className="text-[11.5px] text-muted-foreground">
                    {s.footer.pickupPlace}
                  </span>
                </span>
              </li>
            </ul>
          </div>

          {/* Colecciones */}
          <nav aria-label="Colecciones">
            <p className="kicker text-[9px] text-muted-foreground">
              Colecciones
            </p>
            <ul className="mt-4 space-y-2.5">
              {COLECCIONES.map((c) => (
                <li key={c.href}>
                  <Link
                    href={c.href}
                    className="text-[13.5px] text-ink/75 transition-colors hover:text-gold-deep"
                  >
                    {c.label}
                  </Link>
                </li>
              ))}
            </ul>

            {socialLinks.length > 0 && (
              <>
                <p className="kicker mt-8 text-[9px] text-muted-foreground">
                  Redes sociales
                </p>
                <div className="mt-3 flex items-center gap-2">
                  {socialLinks.map((n) => (
                    <a
                      key={n.label}
                      href={n.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={n.label}
                      className="focusable flex h-10 w-10 items-center justify-center rounded-full border border-ink/12 bg-white text-ink/70 transition-all duration-300 hover:border-gold hover:bg-gold-soft/30 hover:text-gold-deep"
                    >
                      <n.icon className="h-[17px] w-[17px]" />
                    </a>
                  ))}
                </div>
              </>
            )}
          </nav>

          {/* Atención al cliente */}
          <nav aria-label="Atención al cliente">
            <p className="kicker text-[9px] text-muted-foreground">
              Atención al cliente
            </p>
            <ul className="mt-4 space-y-2.5">
              {ATENCION.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="text-[13.5px] text-ink/75 transition-colors hover:text-gold-deep"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Acerca de nosotros */}
          <nav aria-label="Acerca de nosotros">
            <p className="kicker text-[9px] text-muted-foreground">
              Acerca de nosotros
            </p>
            <ul className="mt-4 space-y-2.5">
              {ACERCA.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="text-[13.5px] text-ink/75 transition-colors hover:text-gold-deep"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>

            {metodosActivos.length > 0 && (
              <>
                <p className="kicker mt-8 text-[9px] text-muted-foreground">
                  Formas de pago
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {metodosActivos.map((m) => (
                    <span
                      key={m.id}
                      title={m.hint}
                      className="rounded-md border border-ink/12 bg-white px-2 py-1.5 font-mono text-[8.5px] font-semibold tracking-[0.12em] text-ink/60"
                    >
                      {m.label}
                    </span>
                  ))}
                </div>
                <p className="mt-3 max-w-[240px] text-[10.5px] leading-relaxed text-muted-foreground">
                  El pago se coordina al confirmar tu reserva — sin cargos en
                  línea.
                </p>
              </>
            )}
          </nav>
        </div>

        <div className="hairline my-9" />

        <div className="flex flex-col items-center justify-between gap-3 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-center md:flex-row md:text-left">
          <p className="font-mono text-[10.5px] tracking-[0.18em] text-muted-foreground">
            © {new Date().getFullYear()} {s.general.storeName.toUpperCase()}
          </p>
          <p className="text-[11.5px] text-muted-foreground">
            {s.general.tagline}
          </p>
          <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
            <Link
              href="/legal/privacidad"
              className="transition-colors hover:text-gold-deep"
            >
              Privacidad
            </Link>
            <Link
              href="/legal/cookies"
              className="transition-colors hover:text-gold-deep"
            >
              Cookies
            </Link>
            <Link
              href="/legal/terminos"
              className="transition-colors hover:text-gold-deep"
            >
              Términos
            </Link>
            <p className="font-serif text-[12px] italic text-gold-deep">
              Edición MMXXVI
            </p>
          </div>
        </div>
        {legalParts.length > 0 && (
          <p className="mt-3 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-center text-[10.5px] text-muted-foreground">
            {legalParts.join(" · ")}
          </p>
        )}
      </div>
    </footer>
  );
}
