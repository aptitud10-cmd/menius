// ============================================================
// MENIUS — Subscription Plans Configuration
// ============================================================

// Sin dependencias: pricing-regions.ts importa PLANS, así que este archivo no
// puede importar pricing-regions (ciclo).
import { findRegionalPrice } from '@/lib/stripe-price-env';

export type PlanId = 'free' | 'starter' | 'pro' | 'business';
export type BillingInterval = 'monthly' | 'annual';

export interface PlanConfig {
  id: PlanId;
  name: string;
  description: string;
  description_en?: string;
  /** $0 for the free plan */
  price: { monthly: number; annual: number };
  /** Empty strings for the free plan (no Stripe product) */
  stripePriceId: { monthly: string; annual: string };
  limits: {
    maxProducts: number;
    maxTables: number;
    maxUsers: number;
    maxCategories: number;
    /** Monthly order cap; -1 = unlimited */
    maxOrdersPerMonth: number;
  };
  features: string[];
  features_en?: string[];
  excluded: string[];
  excluded_en?: string[];
  popular?: boolean;
  /** True for the plan that requires no payment card */
  isFree?: boolean;
}

/** Trial length. Must match the INTERVAL in the create_restaurant_with_subscription RPC. */
export const TRIAL_DAYS = 14;

/** No longer enforced — Free plan has unlimited orders to avoid customer-facing failures */
export const FREE_MONTHLY_ORDER_LIMIT = -1;

/**
 * Planes que se pueden contratar hoy. Desde 2026-11 MENIUS vende un solo plan
 * pago (Pro, $149/mes o $1,490/año; antes $79, cambio 2026-11-17). Starter y Business siguen definidos para no
 * romper suscripciones, gates ni datos existentes, pero no se ofrecen.
 */
export const SELLABLE_PLAN_IDS: PlanId[] = ['pro'];

export function isSellablePlan(id: string): id is PlanId {
  return (SELLABLE_PLAN_IDS as string[]).includes(id);
}

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Free',
    description: 'Para probar el producto. Hasta 5 mesas, hasta 15 productos.',
    description_en: 'For trying the product. Up to 5 tables, up to 15 products.',
    price: { monthly: 0, annual: 0 },
    stripePriceId: { monthly: '', annual: '' },
    limits: {
      maxProducts: 15,
      maxTables: 5,
      maxUsers: 1,
      maxCategories: -1,
      maxOrdersPerMonth: -1,
    },
    features: [
      'Menú digital + QR (hasta 5 mesas)',
      'Hasta 15 productos',
      'Pedidos ilimitados',
      'Solo dine-in en efectivo',
      'Soporte por email',
    ],
    features_en: [
      'Digital menu + QR (up to 5 tables)',
      'Up to 15 products',
      'Unlimited orders',
      'Cash dine-in only',
      'Email support',
    ],
    excluded: [
      'Sin marca "Powered by MENIUS"',
      'Pickup y Delivery',
      'Generación de imágenes con IA',
      'MENIUS AI assistant',
      'Notificaciones por email',
      'Analytics',
      'Pagos online',
    ],
    excluded_en: [
      'No "Powered by MENIUS" branding',
      'Pickup & Delivery',
      'AI image generation',
      'MENIUS AI assistant',
      'Email notifications',
      'Analytics',
      'Online payments',
    ],
    isFree: true,
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    description: 'Para restaurantes que inician su digitalización.',
    description_en: 'For restaurants starting their digital journey.',
    price: { monthly: 39, annual: 390 },
    stripePriceId: {
      monthly: (process.env.STRIPE_PRICE_STARTER_MONTHLY ?? '').trim(),
      annual: (process.env.STRIPE_PRICE_STARTER_ANNUAL ?? '').trim(),
    },
    limits: {
      maxProducts: -1,
      maxTables: 15,
      maxUsers: 2,
      maxCategories: -1,
      maxOrdersPerMonth: -1,
    },
    features: [
      'Productos y categorías ilimitados',
      'Menú digital con fotos',
      'QR para hasta 15 mesas',
      'Pedidos online (dine-in + pickup + delivery)',
      'Sin marca MENIUS en el menú',
      'MENIUS AI (asistente de negocio)',
      'Generación de imágenes con IA',
      'Analytics completo (histórico completo)',
      'Notificaciones sonoras',
      'Tablet de pedidos para tu equipo',
      'Pagos online con tarjeta (0% comisión)',
      'Soporte por chat (respuesta en 8h)',
    ],
    features_en: [
      'Unlimited products & categories',
      'Digital menu with photos',
      'QR for up to 15 tables',
      'Online orders (dine-in + pickup + delivery)',
      'No MENIUS branding on menu',
      'MENIUS AI (business assistant)',
      'AI image generation',
      'Full analytics (complete history)',
      'Sound notifications',
      'Order tablet for your staff',
      'Online card payments (0% commission)',
      'Chat support (8h response)',
    ],
    excluded: [
      'Notificaciones email avanzadas',
      'Cocina KDS en tiempo real',
      'Promociones y cupones',
      'Reseñas de clientes',
      'Gestión de equipo',
      'Exportar reportes',
    ],
    excluded_en: [
      'Advanced email notifications',
      'Real-time kitchen KDS',
      'Promotions & coupons',
      'Customer reviews',
      'Team management',
      'Export reports',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    description: 'Todo incluido: menú, pedidos online, pagos y marketing.',
    description_en: 'Everything included: menu, online orders, payments and marketing.',
    price: { monthly: 149, annual: 1490 },
    stripePriceId: {
      monthly: (process.env.STRIPE_PRICE_PRO_MONTHLY ?? '').trim(),
      annual: (process.env.STRIPE_PRICE_PRO_ANNUAL ?? '').trim(),
    },
    limits: {
      maxProducts: -1,
      maxTables: 50,
      maxUsers: 5,
      maxCategories: -1,
      maxOrdersPerMonth: -1,
    },
    features: [
      'Productos y categorías ilimitados',
      'Menú digital con fotos y QR (hasta 50 mesas)',
      'Pedidos online: en mesa, para recoger y delivery',
      'Pagos online con tarjeta (0% comisión de MENIUS)',
      'Dominio propio (lo configuramos por ti)',
      'Sin marca MENIUS en el menú',
      'Generación de imágenes con IA',
      'MENIUS AI (asistente de negocio)',
      'Analytics completo',
      'Cocina KDS en tiempo real',
      'Notificaciones sonoras y por email',
      'Promociones y cupones de descuento',
      'Reseñas de clientes',
      'Tablet de pedidos para tu equipo',
      'Exportar reportes PDF / CSV',
      'Soporte por teléfono, WhatsApp o email',
    ],
    features_en: [
      'Unlimited products and categories',
      'Digital menu with photos and QR (up to 50 tables)',
      'Online orders: dine-in, pickup and delivery',
      'Online card payments (0% MENIUS commission)',
      'Custom domain (we set it up for you)',
      'No MENIUS branding on your menu',
      'AI image generation',
      'MENIUS AI (business assistant)',
      'Full analytics',
      'Real-time kitchen KDS',
      'Sound and email notifications',
      'Promotions & discount coupons',
      'Customer reviews',
      'Order tablet for your staff',
      'Export PDF / CSV reports',
      'Support by phone, WhatsApp or email',
    ],
    excluded: [],
    excluded_en: [],
    popular: true,
  },
  business: {
    id: 'business',
    name: 'Business',
    description: 'Para cadenas y franquicias con múltiples ubicaciones.',
    description_en: 'For chains & franchises with multiple locations.',
    price: { monthly: 149, annual: 1490 },
    stripePriceId: {
      monthly: (process.env.STRIPE_PRICE_BUSINESS_MONTHLY ?? '').trim(),
      annual: (process.env.STRIPE_PRICE_BUSINESS_ANNUAL ?? '').trim(),
    },
    limits: {
      maxProducts: -1,
      maxTables: -1,
      maxUsers: -1,
      maxCategories: -1,
      maxOrdersPerMonth: -1,
    },
    features: [
      'Todo lo de Pro',
      'Mesas ilimitadas',
      'Hasta 3 sucursales incluidas',
      'Dominio personalizado',
      'Exportar datos completos (CSV / Excel)',
      'Acceso API',
      'Onboarding personalizado 1:1 con el equipo MENIUS',
      'Account manager dedicado (chat)',
      'Soporte prioritario (respuesta < 1h)',
    ],
    features_en: [
      'Everything in Pro',
      'Unlimited tables',
      'Up to 3 branches included',
      'Custom domain',
      'Full data export (CSV / Excel)',
      'API access',
      'Personalized 1:1 onboarding with the MENIUS team',
      'Dedicated account manager (chat)',
      'Priority support (response < 1h)',
    ],
    excluded: [],
    excluded_en: [],
  },
};

// Legacy aliases for data created before the plan ID migration
const PLAN_ALIASES: Record<string, PlanId> = {
  basic: 'starter',
  enterprise: 'business',
};

export function resolvePlanId(planId: string): PlanId {
  return (PLAN_ALIASES[planId] ?? planId) as PlanId;
}

export function getPlan(planId: PlanId | string): PlanConfig | null {
  return PLANS[resolvePlanId(planId)] ?? null;
}

export function getPlanByStripePrice(priceId: string): PlanConfig | null {
  // Primero los planes a la venta: si Pro reusa el precio de $149 que tenía
  // Business en Stripe, una suscripción nueva tiene que quedar como Pro.
  const ordered = [
    ...SELLABLE_PLAN_IDS.map((id) => PLANS[id]),
    ...Object.values(PLANS).filter((p) => !isSellablePlan(p.id)),
  ];
  for (const plan of ordered) {
    if (plan.stripePriceId.monthly === priceId || plan.stripePriceId.annual === priceId) {
      return plan;
    }
  }
  // Prices de Pro por país (MXN, EUR, USD 79…): sin esto una suscripción
  // regional no activaría Pro en el webhook ni en la reconciliación.
  if (findRegionalPrice(priceId)) return PLANS.pro;
  return null;
}

export function getIntervalByStripePrice(priceId: string): BillingInterval {
  for (const plan of Object.values(PLANS)) {
    if (plan.stripePriceId.annual === priceId) return 'annual';
  }
  return findRegionalPrice(priceId)?.interval ?? 'monthly';
}

export function isWithinLimit(value: number, limit: number): boolean {
  if (limit === -1) return true;
  return value <= limit;
}
