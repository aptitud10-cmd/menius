/**
 * La nota de la IA del resumen de la mañana: 2–3 frases que conectan los
 * números ("los 2 pedidos que se cancelaron solos fueron a las 12, tu hora
 * pico"). Es lo único que escribe la IA; los números del email salen de la base.
 *
 * Guarda contra inventos: la nota solo puede usar números que aparecen en el
 * texto de datos que recibió. Si trae otro (un "30% más" sacado de la nada),
 * se descarta y el email sale sin nota. Mejor sin nota que con un dato falso
 * en el email que el dueño lee para decidir.
 */
import { callTextAI } from '@/lib/ai-text';
import type { MorningFacts } from './morning-report';

function hourLabel(h: number, en: boolean): string {
  if (en) return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
  return `${h}:00`;
}

/** Los datos en texto, tal como los lee el modelo (y contra los que se valida la nota). */
export function factsToText(f: MorningFacts, currency: string, en: boolean): string {
  const m = (n: number) => `${currency} ${n.toFixed(2)}`;
  const L: string[] = [];
  if (en) {
    L.push(`Sales: ${m(f.sales)} in ${f.orders} orders (average ticket ${m(f.avgTicket)})${f.tips ? `. Tips: ${m(f.tips)}` : ''}.`);
    if (f.lastWeek) L.push(`Same day last week: ${m(f.lastWeek.sales)} in ${f.lastWeek.orders} orders${f.lastWeek.salesPct !== null ? ` (change: ${f.lastWeek.salesPct}%)` : ''}.`);
    L.push(`By type: ${f.byType.pickup} pickup, ${f.byType.delivery} delivery, ${f.byType.dineIn} dine-in.`);
    if (f.top.length) L.push(`Best sellers: ${f.top.map((t) => `${t.name} (${t.qty})`).join(', ')}.`);
    if (f.peak) L.push(`Busiest hour: ${hourLabel(f.peak.hour, true)} with ${f.peak.orders} orders.`);
    if (f.notAccepted.count) L.push(`Orders cancelled automatically because nobody accepted them in time: ${f.notAccepted.count} (${m(f.notAccepted.amount)} lost), at ${f.notAccepted.hours.map((h) => hourLabel(h, true)).join(', ')}.`);
    if (f.cancelled) L.push(`Other cancelled orders: ${f.cancelled}.`);
    if (f.acceptAvgMin !== null) L.push(`Average time to accept an order: ${f.acceptAvgMin} min; accepted after more than 10 min: ${f.acceptSlow}.`);
    L.push(`First-time customers: ${f.newCustomers}. Returning customers: ${f.returningCustomers}.`);
    if (f.deliveryFailed) L.push(`Failed deliveries: ${f.deliveryFailed}.`);
    if (f.incidents) L.push(`Orders with a reported problem: ${f.incidents}.`);
  } else {
    L.push(`Ventas: ${m(f.sales)} en ${f.orders} pedidos (ticket promedio ${m(f.avgTicket)})${f.tips ? `. Propinas: ${m(f.tips)}` : ''}.`);
    if (f.lastWeek) L.push(`Mismo día de la semana pasada: ${m(f.lastWeek.sales)} en ${f.lastWeek.orders} pedidos${f.lastWeek.salesPct !== null ? ` (cambio: ${f.lastWeek.salesPct}%)` : ''}.`);
    L.push(`Por tipo: ${f.byType.pickup} para llevar, ${f.byType.delivery} delivery, ${f.byType.dineIn} en el local.`);
    if (f.top.length) L.push(`Lo más vendido: ${f.top.map((t) => `${t.name} (${t.qty})`).join(', ')}.`);
    if (f.peak) L.push(`Hora con más pedidos: ${hourLabel(f.peak.hour, false)} con ${f.peak.orders} pedidos.`);
    if (f.notAccepted.count) L.push(`Pedidos cancelados solos porque nadie los aceptó a tiempo: ${f.notAccepted.count} (${m(f.notAccepted.amount)} perdidos), a las ${f.notAccepted.hours.map((h) => hourLabel(h, false)).join(', ')}.`);
    if (f.cancelled) L.push(`Otros pedidos cancelados: ${f.cancelled}.`);
    if (f.acceptAvgMin !== null) L.push(`Tiempo promedio para aceptar un pedido: ${f.acceptAvgMin} min; aceptados después de 10 min: ${f.acceptSlow}.`);
    L.push(`Clientes nuevos: ${f.newCustomers}. Clientes que repiten: ${f.returningCustomers}.`);
    if (f.deliveryFailed) L.push(`Entregas fallidas: ${f.deliveryFailed}.`);
    if (f.incidents) L.push(`Pedidos con un problema reportado: ${f.incidents}.`);
  }
  return L.join('\n');
}

/** Números de un texto, normalizados ("1,234.50" → "1234.5", "05" → "5"). */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
    const n = Number(raw.replace(/,/g, ''));
    if (Number.isFinite(n)) out.add(String(n));
  }
  return out;
}

/** ¿Todos los números de la nota están en los datos? (los inventados la invalidan) */
export function noteUsesOnlyKnownNumbers(note: string, factsText: string): boolean {
  const known = numbersIn(factsText);
  // "2" y "3" como palabras sueltas ("2 orders") ya están en los datos si son reales.
  for (const n of numbersIn(note)) if (!known.has(n)) return false;
  return true;
}

export async function writeMorningNote(
  facts: MorningFacts,
  opts: { restaurantName: string; currency: string; en: boolean },
): Promise<string | null> {
  const factsText = factsToText(facts, opts.currency, opts.en);
  const prompt = opts.en
    ? `You write the 2–3 sentence note at the top of a restaurant owner's morning report about YESTERDAY at "${opts.restaurantName}".
Facts (the ONLY information you have):
${factsText}

Rules:
- The email already shows sales, order count and average ticket in big numbers: do NOT repeat them. Pick the 1–2 facts that matter most for the owner today: money lost (orders nobody accepted, failed deliveries, slow accepting), a clear change vs last week, or what drove the day. Connect facts when they relate (e.g. lost orders happened at the busiest hour).
- Don't mention things that didn't happen or data that is missing.
- Use ONLY numbers that appear in the facts, written the same way. Never compute new numbers, percentages or estimates.
- No greetings, no emojis, no generic advice, no marketing. Plain, direct, like a manager talking to the owner. Max 45 words.
- If the day was normal and nothing stands out, say so in one sentence.
Reply as JSON: {"note": "..."}`
    : `Escribes la nota de 2–3 frases al inicio del resumen de la mañana del dueño de "${opts.restaurantName}" sobre AYER.
Datos (es TODO lo que sabes):
${factsText}

Reglas:
- El email ya muestra en grande las ventas, la cantidad de pedidos y el ticket promedio: NO los repitas. Elige los 1–2 datos que más le importan hoy al dueño: plata perdida (pedidos que nadie aceptó, entregas fallidas, aceptar lento), un cambio claro contra la semana pasada, o qué movió el día. Conecta datos cuando se relacionan (ej. los pedidos perdidos fueron en la hora pico).
- No menciones lo que no pasó ni los datos que faltan.
- Usa SOLO números que aparecen en los datos, escritos igual. Nunca calcules números, porcentajes ni estimaciones nuevas.
- Sin saludos, sin emojis, sin consejos genéricos, sin marketing. Simple y directo, como un encargado hablándole al dueño. Máximo 45 palabras. Tutea.
- Si el día fue normal y nada se destaca, dilo en una frase.
Responde en JSON: {"note": "..."}`;

  try {
    const { text } = await callTextAI(prompt, { maxTokens: 400, temperature: 0.3, jsonMode: true });
    const parsed = JSON.parse(text) as { note?: unknown };
    const note = typeof parsed.note === 'string' ? parsed.note.replace(/\s+/g, ' ').trim() : '';
    if (!note || note.length > 500) return null;
    if (!noteUsesOnlyKnownNumbers(note, factsText)) return null;
    return note;
  } catch {
    return null;
  }
}
