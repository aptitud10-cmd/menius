import { checkRateLimitAsync } from '@/lib/rate-limit';

/**
 * Tope DIARIO de la demo de IA sin cuenta, sumando todas las IPs.
 * El límite por IP solo frena a una persona; con IPs rotativas un script lo
 * saltaba y cada imagen se paga (fal / Gemini). Este tope acota el gasto total.
 */
export const DEMO_GLOBAL_DAILY_LIMIT = 40;

export type DemoQuotaResult = 'ok' | 'ip_limit' | 'global_limit';

/**
 * Reserva un uso de la demo ANTES de generar.
 *
 * Antes se contaban filas de ai_enhance_logs, que se insertan DESPUÉS de
 * generar: N pedidos en paralelo pasaban todos el chequeo, y si la consulta
 * fallaba se dejaba pasar. El limitador de Redis cuenta de forma atómica en el
 * momento del pedido, así que el cupo queda tomado aunque la generación falle.
 */
export async function reserveDemoUse(
  kind: 'generate' | 'enhance',
  ip: string,
  perIpHourlyLimit: number,
): Promise<DemoQuotaResult> {
  const perIp = await checkRateLimitAsync(`ai-demo:${kind}:${ip}`, {
    limit: perIpHourlyLimit,
    windowSec: 3600,
  });
  if (!perIp.allowed) return 'ip_limit';

  const global = await checkRateLimitAsync('ai-demo:global', {
    limit: DEMO_GLOBAL_DAILY_LIMIT,
    windowSec: 86400,
  });
  if (!global.allowed) return 'global_limit';

  return 'ok';
}
