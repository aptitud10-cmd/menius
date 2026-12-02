import Link from 'next/link';
import type { ReactNode } from 'react';
import { V2Page } from '@/components/landing-v2/V2Page';
import { V2ScrollSpy } from '@/components/landing-v2/V2ScrollSpy';
import type { SiteLocale } from '@/lib/blog-slugs';

/**
 * Plantilla de las páginas de precios y comparativas (2026-12-02): el mismo
 * formato que Términos/Privacidad (V2LegalDoc), pero con el contenido armado
 * por secciones en vez de partir JSX legal.
 *
 * El primer párrafo (`answer`) responde la pregunta de la página en dos o tres
 * frases: es lo que citan Google y las IA. Las tablas usan `.tbl` con `data-l`
 * en cada celda, así en el celular se ven como fichas con su etiqueta.
 */

export type InfoSection = { id: string; title: string; body: ReactNode };

export function InfoDoc({
  locale,
  alt,
  label,
  title,
  answer,
  updated,
  sections,
  jsonLd,
  end,
}: {
  locale: SiteLocale;
  /** La misma página en el otro idioma. */
  alt: string;
  label: string;
  title: string;
  answer: ReactNode;
  updated: string;
  sections: InfoSection[];
  jsonLd?: object[];
  end: { title: string; text: string; cta: string; href: string };
}) {
  const onThisPage = locale === 'es' ? 'En esta página' : 'On this page';
  const tocList = (
    <ol>
      {sections.map((s, i) => (
        <li key={s.id}>
          <a href={`#${s.id}`}>
            <span>{String(i + 1).padStart(2, '0')}</span>
            {s.title}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <V2Page locale={locale} alt={alt}>
      {jsonLd?.map((ld, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      ))}
      <main id="main-content">
        <header className="ph rule">
          <div className="wrap">
            <span className="stamp label">{label}</span>
            <h1 className="long">{title}</h1>
            <p className="lead">{answer}</p>
            <p className="ph-meta">
              <span>{updated}</span>
            </p>
          </div>
        </header>

        <div className="doc">
          <div className="wrap doc-grid">
            <div className="toc-wrap">
              <nav className="toc toc-d" aria-label={onThisPage} data-toc>
                <p className="toc-h">{onThisPage}</p>
                {tocList}
              </nav>
              <details className="toc toc-m">
                <summary>{onThisPage}</summary>
                {tocList}
              </details>
            </div>

            <article className="doc-prose">
              {sections.map((s, i) => (
                <section key={s.id} id={s.id}>
                  <h2>
                    <span className="n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                    {s.title}
                  </h2>
                  {s.body}
                </section>
              ))}
              <div className="doc-end">
                <p>
                  <b>{end.title}</b>
                  {end.text}
                </p>
                <Link className="btn btn-primary" href={end.href}>{end.cta}</Link>
              </div>
            </article>
          </div>
        </div>
      </main>
      <V2ScrollSpy ids={sections.map((s) => s.id)} />
    </V2Page>
  );
}

/** Tabla de dos o tres columnas; en el celular cada fila es una ficha con la etiqueta de su columna. */
export function InfoTable({
  head,
  rows,
  caption,
  rowHead = false,
}: {
  head: string[];
  rows: ReactNode[][];
  caption?: string;
  /** La primera columna nombra la fila: en el celular es el título de cada ficha, sin etiqueta. */
  rowHead?: boolean;
}) {
  return (
    <div className={rowHead ? 'tbl tbl-rh' : 'tbl'}>
      <table>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                // Un solo hijo: en el celular la celda es una grilla (etiqueta | valor).
                <td key={ci} data-l={head[ci]}><span>{cell}</span></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
