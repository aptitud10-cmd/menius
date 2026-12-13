import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Los precios públicos salen de src/lib/pricing.ts. El 2026-12-10 /setup-profesional
 * seguía mostrando el sitio web a $1,200 (escrito a mano) cuando pricing.ts ya
 * decía $1,900. Este test falla si una de estas páginas vuelve a escribir un
 * precio en dólares a mano.
 */
const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

const PAGES = [
  'app/setup-profesional/page.tsx',
  'app/ai-fotos/page.tsx',
  'app/support/PublicSupportPage.tsx',
  'lib/faq-data.tsx',
];

describe('precios públicos sin escribir a mano', () => {
  it('/setup-profesional toma los precios de pricing.ts', () => {
    const page = src('app/setup-profesional/page.tsx');
    expect(page).not.toMatch(/price:\s*\d/);
    // "$149", "$1,490", "$299"…; "${usd(...)}" no matchea porque sigue una llave.
    expect(page).not.toMatch(/\$\d/);
  });

  it.each(PAGES)('%s no cobra las fotos por plato (decisión 2026-12-10: incluidas en el setup)', (p) => {
    expect(src(p)).not.toMatch(/\$\d+\s*(per dish|por plato|\/plato)/i);
  });
});
