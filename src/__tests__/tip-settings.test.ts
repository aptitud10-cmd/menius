import { describe, it, expect } from 'vitest';
import {
  DEFAULT_TIP_SETTINGS,
  parseTipSettingsInput,
  resolveTipSettings,
  tipChannelOf,
  tipEnabledFor,
} from '@/lib/tip-settings';
import { tipOptions } from '@/lib/order-pricing';
import { saleAmount, summarizeSales } from '@/lib/sales';

const valid = {
  delivery: { enabled: true, percents: [18, 20, 25] },
  pickup: { enabled: false, percents: [10, 15, 20] },
  dine_in: { enabled: true, percents: [12, 15, 18] },
  full_to_staff: true,
};

describe('resolveTipSettings', () => {
  it('null o vacío = lo de fábrica: todo prendido, sin "100 %"', () => {
    expect(resolveTipSettings(null)).toEqual(DEFAULT_TIP_SETTINGS);
    expect(resolveTipSettings({})).toEqual(DEFAULT_TIP_SETTINGS);
    expect(resolveTipSettings('basura')).toEqual(DEFAULT_TIP_SETTINGS);
    expect(DEFAULT_TIP_SETTINGS.delivery.percents).toEqual([15, 18, 20]);
    expect(DEFAULT_TIP_SETTINGS.pickup.percents).toEqual([10, 15, 20]);
    expect(DEFAULT_TIP_SETTINGS.full_to_staff).toBe(false);
  });

  it('usa lo guardado', () => {
    expect(resolveTipSettings(valid)).toEqual(valid);
  });

  it('un valor inválido vuelve al de fábrica sin tocar los demás', () => {
    const r = resolveTipSettings({
      delivery: { enabled: false, percents: [20, 18, 15] }, // al revés
      pickup: { percents: [5, 15, 20] }, // 5 % < mínimo; enabled falta
      full_to_staff: 'yes',
    });
    expect(r.delivery).toEqual({ enabled: false, percents: [15, 18, 20] });
    expect(r.pickup).toEqual({ enabled: true, percents: [10, 15, 20] });
    expect(r.full_to_staff).toBe(false);
  });

  it('no comparte arrays con los de fábrica', () => {
    const r = resolveTipSettings(null);
    r.delivery.percents[0] = 99;
    expect(DEFAULT_TIP_SETTINGS.delivery.percents[0]).toBe(15);
  });
});

describe('parseTipSettingsInput', () => {
  it('acepta lo válido', () => {
    expect(parseTipSettingsInput(valid)).toEqual(valid);
  });

  it('rechaza todo si algo está mal (no corrige en silencio)', () => {
    const bad = (patch: Record<string, unknown>) => parseTipSettingsInput({ ...valid, ...patch });
    expect(bad({ delivery: { enabled: true, percents: [15, 15, 20] } })).toBeNull(); // no crece
    expect(bad({ delivery: { enabled: true, percents: [9, 15, 20] } })).toBeNull(); // < 10
    expect(bad({ delivery: { enabled: true, percents: [15, 20, 31] } })).toBeNull(); // > 30
    expect(bad({ delivery: { enabled: true, percents: [15.5, 18, 20] } })).toBeNull();
    expect(bad({ delivery: { enabled: true, percents: ['15', '18', '20'] } })).toBeNull();
    expect(bad({ delivery: { enabled: true, percents: [15, 18] } })).toBeNull();
    expect(bad({ delivery: { enabled: 'si', percents: [15, 18, 20] } })).toBeNull();
    expect(bad({ dine_in: undefined })).toBeNull();
    expect(bad({ full_to_staff: undefined })).toBeNull();
    expect(parseTipSettingsInput(null)).toBeNull();
    expect(parseTipSettingsInput([])).toBeNull();
  });

  it('descarta claves de más', () => {
    const r = parseTipSettingsInput({ ...valid, hack: 1 });
    expect(r && 'hack' in r).toBe(false);
  });
});

describe('tipEnabledFor / tipChannelOf', () => {
  it('cada tipo de pedido mira su canal', () => {
    expect(tipEnabledFor(valid, 'delivery')).toBe(true);
    expect(tipEnabledFor(valid, 'pickup')).toBe(false);
    expect(tipEnabledFor(valid, 'dine_in')).toBe(true);
    expect(tipEnabledFor(null, 'pickup')).toBe(true);
  });

  it('un tipo desconocido cuenta como pickup', () => {
    expect(tipChannelOf('takeout')).toBe('pickup');
    expect(tipChannelOf(null)).toBe('pickup');
  });
});

describe('tipOptions con los % del dueño', () => {
  const amounts = (s: number, t: string, p?: [number, number, number]) => tipOptions(s, t, p).map((o) => o.amount);

  it('sin % = igual que antes', () => {
    for (const s of [8, 15, 27.98, 37.5, 50, 100]) {
      expect(tipOptions(s, 'delivery', [15, 18, 20])).toEqual(tipOptions(s, 'delivery'));
      expect(tipOptions(s, 'pickup', [10, 15, 20])).toEqual(tipOptions(s, 'pickup'));
    }
  });

  it('pickup 15/20/25 sobre $40 = $6 / $8 / $10', () => {
    expect(amounts(40, 'pickup', [15, 20, 25])).toEqual([6, 8, 10]);
  });

  it('delivery 18/20/25 sobre $50 = $9 / $10 / $13', () => {
    expect(amounts(50, 'delivery', [18, 20, 25])).toEqual([9, 10, 13]);
  });

  it('los pedidos chicos siguen con montos fijos', () => {
    expect(amounts(12, 'delivery', [25, 28, 30])).toEqual([3, 4, 5]);
    expect(amounts(8, 'pickup', [25, 28, 30])).toEqual([1, 2, 3]);
  });
});

describe('ventas sin propina', () => {
  it('saleAmount = total − propina, nunca negativo', () => {
    expect(saleAmount({ total: 35.5, tip_amount: 5 })).toBe(30.5);
    expect(saleAmount({ total: '20', tip_amount: null })).toBe(20);
    expect(saleAmount({ total: 3, tip_amount: 5 })).toBe(0);
  });

  it('summarizeSales: sales sin propina, total con todo, tip aparte', () => {
    const s = summarizeSales([
      { status: 'delivered', payment_method: 'online', payment_status: 'paid', total: 40, tip_amount: 6 },
      { status: 'served', payment_method: 'cash', total: 20, tip_amount: 0 },
      { status: 'cancelled', payment_method: 'cash', total: 99, tip_amount: 9 },
    ]);
    expect(s.count).toBe(2);
    expect(s.total).toBe(60);
    expect(s.sales).toBe(54);
    expect(s.tip).toBe(6);
  });
});
