/**
 * Redis cache for driver tracking tokens.
 * token_prefix (first 16 chars) → { orderId, expiresAt, tokenHash }
 *
 * Eliminates 1 Postgres SELECT per GPS ping on cache hit.
 * Falls back silently to DB when Redis is unavailable.
 *
 * Keyed by prefix so the close/refund paths can evict with the prefix they
 * already have; the entry carries a hash of the FULL token, checked on read,
 * so a forged token that only shares the first 16 chars is a miss (→ DB → 404).
 */

import { createHash } from 'crypto';

interface TokenCacheEntry { orderId: string; expiresAt: string | null }
interface StoredEntry extends TokenCacheEntry { tokenHash?: string }

const prefixOf = (token: string) => token.slice(0, 16);
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

async function getRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const { Redis } = await import('@upstash/redis');
    return new Redis({ url, token });
  } catch {
    return null;
  }
}

export async function getCachedToken(token: string): Promise<TokenCacheEntry | null> {
  try {
    const redis = await getRedis();
    if (!redis) return null;
    const entry = await redis.get<StoredEntry>(`dtoken:${prefixOf(token)}`);
    // Entries written before the hash existed have none: treat as a miss.
    if (!entry || entry.tokenHash !== hashOf(token)) return null;
    return { orderId: entry.orderId, expiresAt: entry.expiresAt };
  } catch {
    return null;
  }
}

export async function setCachedToken(token: string, entry: TokenCacheEntry): Promise<void> {
  try {
    const redis = await getRedis();
    if (!redis) return;
    const stored: StoredEntry = { ...entry, tokenHash: hashOf(token) };
    await redis.set(`dtoken:${prefixOf(token)}`, stored, { ex: 7_200 });
  } catch { /* silent — falls back to DB on next request */ }
}

export async function evictTokenCache(tokenPrefix: string): Promise<void> {
  try {
    const redis = await getRedis();
    if (!redis) return;
    await redis.del(`dtoken:${tokenPrefix}`);
  } catch { /* silent */ }
}
