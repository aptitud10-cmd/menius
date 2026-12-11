import { describe, it, expect, vi } from 'vitest';

// check-plan importa el server client (cookies de Next); la regla pura no lo usa.
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

import { effectivePlanFromSubscription, planMeets, PAST_DUE_GRACE_DAYS } from '@/lib/auth/check-plan';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const day = 86400_000;

describe('effectivePlanFromSubscription', () => {
  it('sin suscripción → free', () => {
    expect(effectivePlanFromSubscription(null, NOW)).toBe('free');
  });

  it('active → su plan', () => {
    expect(effectivePlanFromSubscription({ plan_id: 'pro', status: 'active', trial_end: null }, NOW)).toBe('pro');
  });

  it('trial vigente → su plan; vencido → free', () => {
    const t = (offset: number) => new Date(NOW + offset).toISOString();
    expect(effectivePlanFromSubscription({ plan_id: 'pro', status: 'trialing', trial_end: t(day) }, NOW)).toBe('pro');
    expect(effectivePlanFromSubscription({ plan_id: 'pro', status: 'trialing', trial_end: t(-day) }, NOW)).toBe('free');
  });

  it('past_due: mantiene el plan durante la gracia, después free', () => {
    const since = (days: number) => new Date(NOW - days * day).toISOString();
    expect(effectivePlanFromSubscription({ plan_id: 'pro', status: 'past_due', trial_end: null, past_due_since: since(1) }, NOW)).toBe('pro');
    expect(effectivePlanFromSubscription({ plan_id: 'pro', status: 'past_due', trial_end: null, past_due_since: since(PAST_DUE_GRACE_DAYS + 1) }, NOW)).toBe('free');
    expect(effectivePlanFromSubscription({ plan_id: 'pro', status: 'past_due', trial_end: null, past_due_since: null }, NOW)).toBe('pro');
  });

  it('canceled → free', () => {
    expect(effectivePlanFromSubscription({ plan_id: 'pro', status: 'canceled', trial_end: null }, NOW)).toBe('free');
  });
});

describe('planMeets', () => {
  it('compara en la escala de planes', () => {
    expect(planMeets('pro', 'pro')).toBe(true);
    expect(planMeets('business', 'pro')).toBe(true);
    expect(planMeets('starter', 'pro')).toBe(false);
    expect(planMeets('free', 'pro')).toBe(false);
  });
});
