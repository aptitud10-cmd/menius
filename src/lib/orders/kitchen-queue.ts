/**
 * Cuántos pedidos tiene la cocina antes que este ("2 orders ahead of yours").
 *
 * Saber el lugar en la fila es lo que más calma una espera (Maister, "The
 * Psychology of Waiting Lines"): lo que no se sabe se siente más largo. Solo
 * es un número, nunca datos de otros clientes. Cuenta los pedidos de la misma
 * tienda que ya están en la cocina (aceptados y sin terminar), hechos antes
 * que este y de las últimas 6 h (uno olvidado abierto no es fila real).
 * Los programados para más tarde no cuentan.
 */

type QueueQuery = {
  from: (t: string) => {
    select: (cols: string, opts: { count: 'exact'; head: true }) => {
      eq: (c: string, v: string) => {
        in: (c: string, v: string[]) => {
          lt: (c: string, v: string) => {
            gt: (c: string, v: string) => {
              neq: (c: string, v: string) => {
                or: (f: string) => PromiseLike<{ count: number | null; error: unknown }>;
              };
            };
          };
        };
      };
    };
  };
};

const IN_KITCHEN = ['confirmed', 'preparing', 'almost_ready'];
const WAITING = ['pending', 'confirmed', 'preparing'];
const WINDOW_MS = 6 * 60 * 60 * 1000;

export async function fetchKitchenQueueAhead(
  db: unknown,
  order: { id: string; restaurant_id: string; status: string; created_at: string },
): Promise<number> {
  if (!WAITING.includes(order.status) || !order.created_at) return 0;
  try {
    const nowIso = new Date().toISOString();
    const since = new Date(Date.now() - WINDOW_MS).toISOString();
    const { count, error } = await (db as QueueQuery)
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', order.restaurant_id)
      .in('status', IN_KITCHEN)
      .lt('created_at', order.created_at)
      .gt('created_at', since)
      .neq('id', order.id)
      .or(`scheduled_for.is.null,scheduled_for.lte.${nowIso}`);
    if (error || count == null) return 0;
    return Math.max(0, count);
  } catch {
    return 0;
  }
}
