import type { Metadata } from "next";
import Link from "next/link";
import {
  getFaqCategories,
  getFaqPageText,
  extractFaqText,
} from "@/lib/faq-data";
import { supportEmail, supportWhatsAppLink } from "@/lib/support-contact";
import { V2Page } from "@/components/landing-v2/V2Page";
import { V2ScrollSpy } from "@/components/landing-v2/V2ScrollSpy";
import { faqPath, type SiteLocale } from "@/lib/blog-slugs";
import { url } from "@/lib/site-url";

/**
 * Metadata por idioma: /faq (inglés, el mercado principal) y /es/faq, cada una
 * con su canonical y hreflang hacia la otra. Antes era una sola URL que cambiaba
 * de idioma por cookie, con el título fijo en español y el texto en inglés.
 */
export function faqMetadata(locale: SiteLocale): Metadata {
  const isEs = locale === "es";
  const title = isEs ? "Preguntas frecuentes" : "Frequently asked questions";
  const description = isEs
    ? "Respuestas sobre MENIUS: configuración, precios, pedidos, pagos con tarjeta, la tablet del mostrador, la cocina, el repartidor y el soporte."
    : "Answers about MENIUS: setup, pricing, orders, card payments, the counter tablet, the kitchen screen, your drivers and support.";
  return {
    // Sin '| MENIUS': el layout raíz lo agrega con template '%s | MENIUS'.
    title,
    description,
    alternates: {
      canonical: url(faqPath(locale)),
      languages: { en: url(faqPath("en")), es: url(faqPath("es")), "x-default": url(faqPath("en")) },
    },
    openGraph: { title: `${title} — MENIUS`, description, type: "website", url: url(faqPath(locale)), locale: isEs ? "es_US" : "en_US" },
  };
}

/**
 * FAQ (fase 2 del rediseño): las 7 categorías en una sola página con anclas
 * (Google y Ctrl+F ven todo). Desktop: lista de categorías fija con
 * scroll-spy. Tablet/celular: chips fijos arriba. Acordeón <details> sin JS.
 */
export function FaqView({ locale }: { locale: SiteLocale }) {
  const categories = getFaqCategories(locale);
  const pt = getFaqPageText(locale);
  // Contacto: WhatsApp con el mensaje ya escrito, sin mostrar el número, y el correo.
  const wa = supportWhatsAppLink(locale);
  const email = supportEmail(locale);
  const totalQuestions = categories.reduce(
    (acc, cat) => acc + cat.questions.length,
    0,
  );

  // JSON-LD schema for SEO (all questions)
  const allQuestions = categories.flatMap((cat) => cat.questions);
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: allQuestions.map((q) => ({
      "@type": "Question",
      name: q.q,
      acceptedAnswer: { "@type": "Answer", text: extractFaqText(q.a) },
    })),
  };

  return (
    <V2Page locale={locale} alt={faqPath(locale === "es" ? "en" : "es")}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }}
      />
      <main id="main-content">
        <header className="ph ph-split">
          <div className="wrap">
            <div>
              <span className="stamp label">{pt.badge}</span>
              <h1>{pt.title}</h1>
            </div>
            <p className="lead">
              {totalQuestions}
              {pt.subtitleSuffix}
            </p>
          </div>
        </header>

        <div className="faqp">
          <div className="wrap faqp-grid">
            <nav className="cats" aria-label={pt.categoriesLabel} data-toc>
              <h2>{pt.categories}</h2>
              <ul>
                {categories.map((cat, i) => (
                  <li key={cat.id}>
                    <a href={`#${cat.id}`} aria-current={i === 0 ? "true" : undefined}>
                      {cat.title}
                      <b>{cat.questions.length}</b>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div>
              <nav className="chips" aria-label={pt.categoriesLabel}>
                {categories.map((cat, i) => (
                  <a key={cat.id} href={`#${cat.id}`} aria-current={i === 0 ? "true" : undefined}>
                    {cat.title} <b>{cat.questions.length}</b>
                  </a>
                ))}
              </nav>

              {categories.map((cat, ci) => (
                <section className="cat" id={cat.id} key={cat.id} aria-labelledby={`faq-${cat.id}`}>
                  <div className="cat-h">
                    <h2 id={`faq-${cat.id}`}>{cat.title}</h2>
                    <span>{pt.questions(cat.questions.length)}</span>
                  </div>
                  {cat.questions.map((item, qi) => (
                    <details className="q" key={item.q} open={ci === 0 && qi === 0}>
                      <summary>{item.q}</summary>
                      <div className="a">{item.a}</div>
                    </details>
                  ))}
                </section>
              ))}

              <section className="ask band-dark" aria-labelledby="faq-ask">
                <div>
                  <h2 id="faq-ask">{pt.ctaTitle}</h2>
                  <p>{pt.ctaSubtitle}</p>
                </div>
                <div className="acts">
                  {wa && <a className="big" href={wa}>WhatsApp</a>}
                  <a className={wa ? "tlink" : "big"} href={`mailto:${email}`}>{email}</a>
                  <Link className="tlink" href="/demo">{pt.ctaDemo}</Link>
                </div>
              </section>
            </div>
          </div>
        </div>
      </main>
      <V2ScrollSpy ids={categories.map((c) => c.id)} />
    </V2Page>
  );
}
