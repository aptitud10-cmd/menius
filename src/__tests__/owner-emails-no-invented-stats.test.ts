import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Los emails al dueño (y el prompt del optimizador, que la IA repite) no deben
 * prometer resultados con cifras que no medimos: "venden 30% más", "las promos
 * aumentan ventas 15-20%". Si algún día hay un dato propio, va con su fuente.
 */
const FILES = [
  'src/app/api/cron/daily-summary/route.ts',
  'src/app/api/cron/email-automations/route.ts',
  'src/app/api/cron/menu-optimizer-alerts/route.ts',
  'src/lib/notifications/retention-emails.ts',
];

const INVENTED = [
  /\d+\s*%\s*(?:more|less|más|menos)/i,
  /(?:sell|venden|se venden)\s+(?:up to|hasta)/i,
  /(?:increase|aumenta\w*)[^.'"`]{0,40}\d+\s*[-–]\s*\d+\s*%/i,
  /-\s*\d+\s*%\s*conversi/i,
];

describe('emails al dueño sin cifras inventadas', () => {
  for (const f of FILES) {
    it(f, () => {
      const src = readFileSync(join(process.cwd(), f), 'utf8');
      for (const re of INVENTED) expect(src).not.toMatch(re);
    });
  }
});
