/**
 * Público "Grandes compradores" de las campañas de email: el 20 % de los
 * clientes que más gastaron (mínimo 1). Relativo a la tienda, no a la moneda:
 * un corte fijo ("más de 100") en pesos colombianos incluía a casi todos.
 */
export const TOP_SPENDERS_FRACTION = 0.2;

/** Cuántos clientes entran: 20 % del público, mínimo 1 (0 si no hay nadie). */
export function topSpendersCount(poolSize: number): number {
  const n = Math.floor(Number(poolSize) || 0);
  if (n <= 0) return 0;
  return Math.max(1, Math.floor(n * TOP_SPENDERS_FRACTION));
}

/**
 * Los que más gastaron. `poolSize` = tamaño total del público (puede ser mayor
 * que `customers` si la consulta vino con límite y ordenada por gasto).
 * Quien no gastó nada nunca cuenta como gran comprador.
 */
export function pickTopSpenders<T extends { total_spent: number | string | null }>(
  customers: readonly T[],
  poolSize: number = customers.length,
): T[] {
  const spent = (c: T) => Number(c.total_spent) || 0;
  return [...customers]
    .sort((a, b) => spent(b) - spent(a))
    .slice(0, topSpendersCount(poolSize))
    .filter((c) => spent(c) > 0);
}
