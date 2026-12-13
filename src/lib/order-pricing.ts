import { computeTaxAmount } from "./tax-presets";

export interface PricedItem {
  product_id: string;
  variant_id?: string | null;
  qty: number;
  extras: { extra_id: string; price: number }[];
  modifiers?: { option_id?: string | null; price_delta?: number }[];
}

export interface ProductRecord {
  id: string;
  price: number;
}
export interface VariantRecord {
  id: string;
  product_id: string;
  price_delta: number;
}
export interface ExtraRecord {
  id: string;
  product_id: string;
  price: number;
}
export interface ModOptionRecord {
  id: string;
  price_delta: number;
}

export interface CanonicalModifier {
  group_id: string;
  group_name: string;
  option_id: string;
  option_name: string;
  price_delta: number;
}

/**
 * Reconstruye los modificadores de un ítem desde la DB. Descarta opciones
 * inexistentes o '__legacy', opciones de grupos que no son de este producto y
 * repetidas; nombres y precio salen de la DB, nunca del cliente (antes un
 * option_id '__legacy' con option_name "Large" pasaba gratis a cocina).
 */
export function canonicalizeModifiers(
  modifiers: ReadonlyArray<{ option_id?: string | null }>,
  productGroups: ReadonlyArray<{ id: string; name: string }>,
  modOptionMap: Map<string, { id: string; group_id: string; name: string; price_delta: number | string | null }>,
): { modifiers: CanonicalModifier[]; dropped: number } {
  const groupById = new Map(productGroups.map((g) => [g.id, g]));
  const seen = new Set<string>();
  const out: CanonicalModifier[] = [];
  let dropped = 0;
  for (const m of modifiers) {
    const opt = m.option_id ? modOptionMap.get(m.option_id) : undefined;
    const grp = opt ? groupById.get(opt.group_id) : undefined;
    if (!opt || !grp || seen.has(opt.id)) {
      dropped++;
      continue;
    }
    seen.add(opt.id);
    out.push({
      group_id: grp.id,
      group_name: grp.name,
      option_id: opt.id,
      option_name: opt.name,
      price_delta: Number(opt.price_delta) || 0,
    });
  }
  return { modifiers: out, dropped };
}

export interface UnitPriceResult {
  unitPrice: number;
  error?: string;
}

export function computeUnitPrice(
  item: PricedItem,
  productMap: Map<string, ProductRecord>,
  variantMap: Map<string, VariantRecord>,
  extraMap: Map<string, ExtraRecord>,
  modOptionMap: Map<string, ModOptionRecord>,
): UnitPriceResult {
  const dbProduct = productMap.get(item.product_id);
  if (!dbProduct) return { unitPrice: 0, error: "product_not_found" };

  let unitPrice = Number(dbProduct.price);

  if (item.variant_id) {
    const v = variantMap.get(item.variant_id);
    if (!v || v.product_id !== item.product_id)
      return { unitPrice: 0, error: "invalid_variant" };
    unitPrice += Number(v.price_delta);
  }

  for (const ex of item.extras) {
    const dbExtra = extraMap.get(ex.extra_id);
    if (!dbExtra || dbExtra.product_id !== item.product_id)
      return { unitPrice: 0, error: "invalid_extra" };
    unitPrice += Number(dbExtra.price);
  }

  for (const mod of item.modifiers ?? []) {
    const oid = mod.option_id ?? "";
    const isLegacy = !oid || oid.startsWith("__legacy");
    if (!isLegacy) {
      const dbOpt = modOptionMap.get(oid);
      if (dbOpt) unitPrice += Number(dbOpt.price_delta);
      // unknown option_id → $0 (security: never trust client price)
    }
    // legacy → $0 (intentional)
  }

  // Negative deltas are legitimate — a cheaper option inside a container product
  // (Buccaneer's Seltzer Water is -$1.10 on a $3.55 soda) — but they must never
  // drive the line below zero, which would turn an order into a credit.
  return { unitPrice: Math.max(0, unitPrice) };
}

export interface OrderTotalsInput {
  items: Array<{ unit_price: number; qty: number }>;
  deliveryFee: number;
  isDelivery: boolean;
  rawTip: number;
  discountAmt: number;
  loyaltyDiscountAmt: number;
  taxRate: number;
  taxIncluded: boolean;
}

export interface OrderTotals {
  subtotal: number;
  tipAmt: number;
  deliveryFeeAmt: number;
  totalDiscountAmt: number;
  taxAmt: number;
  total: number;
}

/**
 * ¿El pedido puede llevar propina? Solo si se cobra con tarjeta (online / wallet).
 * Si paga en efectivo, la propina la da en mano: meterla en el pedido hacía que
 * el ticket y el repartidor cobraran una propina que el cliente no pensaba dar
 * por ahí (Pedro, 2026-11-14). El checkout no la ofrece y /api/orders la ignora.
 */
export function tipAllowedFor(paymentMethod: string | null | undefined): boolean {
  return paymentMethod === 'online' || paymentMethod === 'wallet';
}

export interface TipOption {
  /** Monto en dólares enteros. */
  amount: number;
  /** % real que representa sobre el subtotal (redondeado, 0 si no hay subtotal). */
  pct: number;
}

/**
 * Los 3 botones de propina, en dólares redondos (la gente deja $1, $2, $4, $10;
 * no $2.69). Subtotal < $10 → $1/$2/$3. Si no: A = ceil(10%), B = max(A+1,
 * round(15%)), C = max(B+1, round(20%)). A ≥ 10% cumple el mínimo que pide NYC
 * (LL 107/108 de 2025). Se calcula en centavos para que 10% de $30 no dé $4 por
 * error de coma flotante.
 *
 * Delivery tiene sus propios montos (Pedro 2026-12-13): cerca de 15 / 18 / 20 %
 * con piso de $3 / $4 / $5, porque el repartidor hace el mismo viaje con un
 * pedido de $12 que con uno de $50. Bajo $20 son $3 / $4 / $5 fijos y sin % (un
 * "33%" debajo de $5 se lee como presión, igual que Square bajo $10).
 *
 * `percents`: los tres % que eligió el dueño (lib/tip-settings.ts). Sin ellos,
 * los de fábrica: delivery 15/18/20, pickup y mesa 10/15/20. Los pisos y los
 * montos fijos de pedidos chicos no cambian.
 */
export function tipOptions(
  subtotal: number,
  orderType?: string | null,
  percents?: readonly [number, number, number] | null,
): TipOption[] {
  const cents = Number.isFinite(subtotal) && subtotal > 0 ? Math.round(subtotal * 100) : 0;
  const at = (pct: number) => (cents * pct) / 10000;
  if (orderType === 'delivery') {
    const [p1, p2, p3] = percents ?? [15, 18, 20];
    if (cents < 2000) return [3, 4, 5].map((amount) => ({ amount, pct: 0 }));
    const a = Math.max(3, Math.round(at(p1)));
    const b = Math.max(a + 1, Math.round(at(p2)));
    const c = Math.max(b + 1, Math.round(at(p3)));
    return [a, b, c].map((amount) => ({ amount, pct: Math.round((amount * 10000) / cents) }));
  }
  const [p1, p2, p3] = percents ?? [10, 15, 20];
  let amounts: number[];
  if (cents < 1000) {
    amounts = [1, 2, 3];
  } else {
    const a = Math.ceil(at(p1));
    const b = Math.max(a + 1, Math.round(at(p2)));
    const c = Math.max(b + 1, Math.round(at(p3)));
    amounts = [a, b, c];
  }
  return amounts.map((amount) => ({
    amount,
    pct: cents > 0 ? Math.round((amount * 10000) / cents) : 0,
  }));
}

/**
 * Botón de propina marcado al entrar al checkout: en delivery el del medio (más
 * de la mitad de la gente siempre deja propina en delivery); en pickup y mesa
 * ninguno, porque ahí una propina ya puesta se siente como un cobro. El cliente
 * siempre puede cambiarla o quitarla ("Ninguna" tiene el mismo tamaño).
 */
export function defaultTipIndex(orderType: string | null | undefined): number | null {
  return orderType === 'delivery' ? 1 : null;
}

/**
 * Propina "Otra": el cliente escribe un monto o un %. Devuelve dólares con 2
 * decimales, nunca negativa ni mayor al subtotal (el server la recorta igual).
 */
export function customTipAmount(value: number, mode: '$' | '%', subtotal: number): number {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(subtotal) || subtotal <= 0) return 0;
  const raw = mode === '%' ? (subtotal * value) / 100 : value;
  return Math.round(Math.min(raw, subtotal) * 100) / 100;
}

export function computeOrderTotals(input: OrderTotalsInput): OrderTotals {
  const subtotal = input.items.reduce(
    (sum, i) => sum + i.unit_price * i.qty,
    0,
  );

  // Tip clamped to 100% of subtotal
  const tipAmt = Math.min(Math.max(0, input.rawTip), subtotal);

  const deliveryFeeAmt = input.isDelivery ? input.deliveryFee : 0;

  const totalDiscountAmt = input.discountAmt + input.loyaltyDiscountAmt;
  const taxableBase = Math.max(0, subtotal - totalDiscountAmt);
  const taxAmt = computeTaxAmount(
    taxableBase,
    input.taxRate,
    input.taxIncluded,
  );

  const total = Math.max(
    0,
    subtotal -
      totalDiscountAmt +
      tipAmt +
      deliveryFeeAmt +
      (input.taxIncluded ? 0 : taxAmt),
  );

  return { subtotal, tipAmt, deliveryFeeAmt, totalDiscountAmt, taxAmt, total };
}

export interface SubscriptionSnapshot {
  status: string;
  trial_end?: string | null;
  plan_id?: string | null;
  /** ISO timestamp del primer fallo de cobro; ausente en filas legacy. */
  past_due_since?: string | null;
}

/** Debe coincidir con PAST_DUE_GRACE_DAYS en src/lib/auth/check-plan.ts */
const PAST_DUE_GRACE_DAYS = 7;

/**
 * ¿El restaurante está en el plan gratis (sin pagos online)? Pago vigente =
 * suscripción activa, prueba vigente o past_due dentro de los días de gracia.
 */
export function isFreeTierPlan(
  sub: SubscriptionSnapshot | null,
  now: Date = new Date(),
): boolean {
  if (!sub) return true;

  const { status } = sub;
  if (status === "active") return false;

  if (status === "past_due") {
    // Sin timestamp legacy: no cortar al cliente del que no tenemos datos de grace.
    if (!sub.past_due_since) return false;
    const graceEnd =
      new Date(sub.past_due_since).getTime() + PAST_DUE_GRACE_DAYS * 86400_000;
    return now.getTime() >= graceEnd;
  }

  const trialStillValid = !!sub.trial_end && new Date(sub.trial_end) > now;
  return !trialStillValid;
}

/**
 * Cubiertos, servilletas y salsas: solo si el cliente los pidió EXPLÍCITAMENTE.
 * NYC "Skip the Stuff" (Local Law 17/2023) exige que el pedido online vaya sin
 * ellos por defecto. Un campo ausente, null o cualquier cosa que no sea `true`
 * cuenta como "no".
 */
export function utensilsRequested(value: unknown): boolean {
  return value === true;
}
