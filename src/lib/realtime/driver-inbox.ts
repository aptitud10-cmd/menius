/**
 * Toque al Counter: "hay algo nuevo del repartidor" (emergencia o efectivo
 * entregado). Solo un aviso sin datos por Broadcast HTTP; el Counter vuelve a
 * leer /api/counter/driver-inbox (con su sesión) para ver qué es. Si el toque se
 * pierde, la consulta cada 15 s lo levanta igual.
 */
import { createLogger } from '@/lib/logger';

const logger = createLogger('driver-inbox');

export const driverInboxTopic = (restaurantId: string) => `driver-inbox:${restaurantId}`;

export async function pingDriverInbox(restaurantId: string): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        messages: [{ topic: driverInboxTopic(restaurantId), event: 'ping', payload: { ts: Date.now() } }],
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) logger.warn('driver inbox ping failed', { status: res.status });
  } catch (err: unknown) {
    logger.warn('driver inbox ping failed', { error: err instanceof Error ? err.message : String(err) });
  }
}
