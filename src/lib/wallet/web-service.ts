import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { UUID_RE } from '@/lib/constants';
import { walletConfig } from './config';

// Helpers del "web service" que Apple llama por cada pase
// (developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes).

const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Valida "Authorization: ApplePass <token>" contra el customer_token del pedido
 * (es el authenticationToken que va dentro del pase). Devuelve el pedido o null.
 */
export async function authorizePass(
  req: NextRequest,
  db: SupabaseClient,
  passTypeId: string,
  serial: string,
): Promise<{ id: string } | null> {
  const cfg = walletConfig();
  if (!cfg || passTypeId !== cfg.passTypeId || !UUID_RE.test(serial)) return null;
  const header = req.headers.get('authorization') ?? '';
  const m = header.match(/^ApplePass\s+(\S+)$/);
  if (!m) return null;
  const { data } = await db.from('orders').select('id, customer_token').eq('id', serial).maybeSingle();
  const token = (data as { customer_token?: string | null } | null)?.customer_token;
  if (!data || !token || !safeEq(token, m[1])) return null;
  return { id: data.id as string };
}

/** deviceLibraryIdentifier y pushToken: texto corto sin espacios. */
export const DEVICE_RE = /^[A-Za-z0-9._-]{1,128}$/;
export const PUSH_TOKEN_RE = /^[A-Fa-f0-9]{32,200}$/;
