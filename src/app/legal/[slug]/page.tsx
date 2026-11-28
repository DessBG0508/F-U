import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SiteShell } from "@/components/fu/site-shell";
import { JsonLd } from "@/components/fu/json-ld";
import { LEGAL_DOCS, legalBySlug } from "@/lib/legal-content";
import {
  breadcrumbJsonLd,
  faqJsonLd,
  pageMetadata,
  seoDescription,
} from "@/lib/seo";
import Link from "next/link";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const doc = legalBySlug(slug);
  if (!doc)
    return {
      title: "Página no encontrada",
      robots: { index: false, follow: false },
    };
  return pageMetadata({
    title: doc.title,
    description: seoDescription(doc.intro, 155),
    path: `/legal/${doc.slug}`,
  });
}

/** FAQPage: pregunta = heading del doc · respuesta = párrafos + bullets. */
function faqFromDoc(doc: NonNullable<ReturnType<typeof legalBySlug>>) {
  return doc.sections.map((s) => ({
    q: s.heading,
    a: [
      ...(s.paragraphs ?? []),
      ...(s.bullets ? [s.bullets.join(" ")] : []),
    ].join(" "),
  }));
}

export default async function LegalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const doc = legalBySlug(slug);
  if (!doc) notFound();

  // Slugs legacy (compliance MMXXVI): los antiguos redirigen al canónico.
  if (doc.slug !== slug) redirect(`/legal/${doc.slug}`);

  const others = LEGAL_DOCS.filter((d) => d.slug !== doc.slug).slice(0, 4);

  return (
    <SiteShell>
      {/* BreadcrumbList en todas las legales · FAQPage en preguntas-frecuentes */}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", href: "/" },
          { name: doc.title, href: `/legal/${doc.slug}` },
        ])}
      />
      {doc.slug === "preguntas-frecuentes" && (
        <JsonLd data={faqJsonLd(faqFromDoc(doc))} />
      )}
      <div className="fu-grain min-h-screen bg-gradient-to-b from-pearl via-white to-pearl-deep/60 pb-24 pt-[104px]">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <nav
            aria-label="Ruta de navegación"
            className="flex items-center gap-2 text-[12px] text-muted-foreground"
          >
            <Link
              href="/"
              className="transition-colors hover:text-gold-deep"
            >
              Inicio
            </Link>
            <span aria-hidden>/</span>
            <span className="text-gold-deep">{doc.title}</span>
          </nav>

          <p className="kicker mt-8 text-[9px] text-gold-deep">{doc.kicker}</p>
          <h1 className="mt-3 font-serif text-5xl font-semibold leading-[1.02] text-ink md:text-6xl">
            {doc.title}
          </h1>
          <p className="mt-5 max-w-xl text-[14.5px] leading-relaxed text-muted-foreground">
            {doc.intro}
          </p>
          <div className="hairline my-10" />

          <div className="space-y-10">
            {doc.sections.map((s, i) => (
              <section key={s.heading} aria-labelledby={`sec-${i}`}>
                <h2
                  id={`sec-${i}`}
                  className="flex items-baseline gap-3 font-serif text-2xl font-semibold text-ink"
                >
                  <span className="font-mono text-[11px] font-normal tracking-[0.3em] text-gold-deep">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {s.heading}
                </h2>
                {s.paragraphs?.map((p, j) => (
                  <p
                    key={j}
                    className="mt-3 text-[13.5px] leading-relaxed text-ink/75"
                  >
                    {p}
                  </p>
                ))}
                {s.bullets && (
                  <ul className="mt-3 space-y-2">
                    {s.bullets.map((b, j) => (
                      <li
                        key={j}
                        className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-ink/75"
                      >
                        <span
                          aria-hidden
                          className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-gold-bright"
                        />
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
                {s.table && (
                  <div className="fu-scroll mt-4 overflow-x-auto rounded-2xl border border-ink/10 bg-white/85">
                    <table className="w-full text-left text-[12px]">
                      <thead>
                        <tr className="border-b border-ink/10 bg-pearl-deep/50">
                          {s.table.headers.map((h) => (
                            <th
                              key={h}
                              className="px-4 py-2.5 font-semibold text-ink"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {s.table.rows.map((row, ri) => (
                          <tr
                            key={ri}
                            className="border-b border-ink/6 align-top last:border-0"
                          >
                            {row.map((cell, ci) => (
                              <td
                                key={ci}
                                className="px-4 py-2.5 text-ink/75"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ))}
          </div>

          <div className="hairline my-12" />

          <p className="kicker text-[9px] text-muted-foreground">
            Sigue leyendo
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {others.map((o) => (
              <Link
                key={o.slug}
                href={`/legal/${o.slug}`}
                className="focusable rounded-full border border-ink/12 bg-white/80 px-4 py-2 text-[12px] font-medium text-ink/75 transition-all duration-300 hover:border-gold hover:text-gold-deep"
              >
                {o.title}
              </Link>
            ))}
          </div>

          <p className="mt-12 text-[12px] leading-relaxed text-muted-foreground">
            Última actualización: MMXXVI · ¿Dudas sobre este documento?
            Escríbenos a{" "}
            <a
              href="mailto:atencion@fuperfumes.com"
              className="text-gold-deep underline underline-offset-4"
            >
              atencion@fuperfumes.com
            </a>
          </p>
        </div>
      </div>
    </SiteShell>
  );
}
