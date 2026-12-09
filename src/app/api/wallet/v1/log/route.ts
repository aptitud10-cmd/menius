import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const logger = createLogger('wallet');

/** Apple: errores del iPhone con nuestros pases (quedan en los logs de Vercel). */
export async function POST(req: NextRequest) {
  const rl = await checkRateLimitAsync(`wallet-log:${getClientIP(req)}`, { limit: 20, windowSec: 60 });
  if (!rl.allowed) return new NextResponse(null, { status: 200 });
  try {
    const body = (await req.json()) as { logs?: unknown };
    const logs = Array.isArray(body.logs) ? body.logs.filter((l): l is string => typeof l === 'string').slice(0, 10) : [];
    for (const line of logs) logger.warn('apple wallet log', { line: line.slice(0, 500) });
  } catch { /* cuerpo inválido */ }
  return new NextResponse(null, { status: 200 });
}
