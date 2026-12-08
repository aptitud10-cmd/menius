import { describe, it, expect } from 'vitest';
import {
  signupSchema,
  loginSchema,
  createRestaurantSchema,
  publicOrderSchema,
  categorySchema,
  productSchema,
  campaignSchema,
} from '@/lib/validations';

describe('signupSchema', () => {
  it('accepts valid signup data', () => {
    const result = signupSchema.safeParse({
      full_name: 'Juan Garcia',
      email: 'juan@test.com',
      password: '12345678',
    });
    expect(result.success).toBe(true);
  });

  it('rejects short name', () => {
    const result = signupSchema.safeParse({ full_name: 'J', email: 'juan@test.com', password: '12345678' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid email', () => {
    const result = signupSchema.safeParse({ full_name: 'Juan', email: 'not-email', password: '12345678' });
    expect(result.success).toBe(false);
  });

  it('rejects short password', () => {
    const result = signupSchema.safeParse({ full_name: 'Juan', email: 'juan@test.com', password: '123' });
    expect(result.success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('accepts valid login', () => {
    const result = loginSchema.safeParse({ email: 'test@test.com', password: 'password' });
    expect(result.success).toBe(true);
  });

  it('rejects empty password', () => {
    const result = loginSchema.safeParse({ email: 'test@test.com', password: '' });
    expect(result.success).toBe(false);
  });
});

describe('createRestaurantSchema', () => {
  it('accepts valid restaurant data', () => {
    const result = createRestaurantSchema.safeParse({ name: 'Mi Restaurante', slug: 'mi-restaurante' });
    expect(result.success).toBe(true);
  });

  it('rejects email as name', () => {
    const result = createRestaurantSchema.safeParse({ name: 'test@email.com', slug: 'test' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid slug characters', () => {
    const result = createRestaurantSchema.safeParse({ name: 'Test', slug: 'Mi Restaurante!' });
    expect(result.success).toBe(false);
  });

  it('rejects slug with uppercase', () => {
    const result = createRestaurantSchema.safeParse({ name: 'Test', slug: 'MiRest' });
    expect(result.success).toBe(false);
  });

  it('provides default timezone and currency', () => {
    const result = createRestaurantSchema.safeParse({ name: 'Test', slug: 'test' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.timezone).toBe('America/Mexico_City');
      expect(result.data.currency).toBe('MXN');
    }
  });
});

describe('categorySchema', () => {
  it('accepts valid category', () => {
    const result = categorySchema.safeParse({ name: 'Entradas' });
    expect(result.success).toBe(true);
  });

  it('rejects empty name', () => {
    const result = categorySchema.safeParse({ name: '' });
    expect(result.success).toBe(false);
  });

  it('provides defaults', () => {
    const result = categorySchema.safeParse({ name: 'Bebidas' });
    if (result.success) {
      expect(result.data.sort_order).toBe(0);
      expect(result.data.is_active).toBe(true);
    }
  });
});

describe('productSchema', () => {
  it('accepts valid product', () => {
    const result = productSchema.safeParse({
      name: 'Hamburguesa',
      price: 12.99,
      category_id: '123e4567-e89b-12d3-a456-426614174000',
    });
    expect(result.success).toBe(true);
  });

  it('rejects negative price', () => {
    const result = productSchema.safeParse({
      name: 'Hamburguesa',
      price: -5,
      category_id: '123e4567-e89b-12d3-a456-426614174000',
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid category UUID', () => {
    const result = productSchema.safeParse({ name: 'Test', price: 10, category_id: 'not-uuid' });
    expect(result.success).toBe(false);
  });
});

describe('publicOrderSchema', () => {
  const validOrder = {
    customer_name: 'Juan',
    customer_phone: '+18095551234',
    notes: '',
    items: [{
      product_id: '123e4567-e89b-12d3-a456-426614174000',
      variant_id: null,
      qty: 2,
      unit_price: 10,
      line_total: 20,
      notes: '',
      extras: [],
    }],
  };

  it('accepts valid order', () => {
    const result = publicOrderSchema.safeParse(validOrder);
    expect(result.success).toBe(true);
  });

  it('rejects empty customer name', () => {
    const result = publicOrderSchema.safeParse({ ...validOrder, customer_name: '' });
    expect(result.success).toBe(false);
  });

  it('rejects short phone', () => {
    const result = publicOrderSchema.safeParse({ ...validOrder, customer_phone: '123' });
    expect(result.success).toBe(false);
  });

  it('rejects empty items', () => {
    const result = publicOrderSchema.safeParse({ ...validOrder, items: [] });
    expect(result.success).toBe(false);
  });

  it('transforms undefined variant_id to null', () => {
    const order = { ...validOrder, items: [{ ...validOrder.items[0], variant_id: undefined }] };
    const result = publicOrderSchema.safeParse(order);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.items[0].variant_id).toBeNull();
    }
  });

  it('transforms empty string variant_id to null', () => {
    const order = { ...validOrder, items: [{ ...validOrder.items[0], variant_id: '' }] };
    const result = publicOrderSchema.safeParse(order);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.items[0].variant_id).toBeNull();
    }
  });
});

describe('promotionSchema (form del panel)', () => {
  it('acepta lo que manda el panel: números, sin límite de usos y mínimo con el nombre de la columna', async () => {
    const { promotionSchema } = await import('@/lib/validations');
    const r = promotionSchema.safeParse({
      code: ' bienvenido20 ', discount_type: 'percentage', discount_value: 20,
      min_order: 15, max_uses: null, expires_at: '2026-12-31T23:59',
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.code).toBe('BIENVENIDO20');
      expect(r.data.min_order).toBe(15);
      expect(r.data.max_uses ?? null).toBeNull();
    }
  });

  it('rechaza el valor como texto y el porcentaje mayor a 100', async () => {
    const { promotionSchema } = await import('@/lib/validations');
    expect(promotionSchema.safeParse({ code: 'AB', discount_type: 'fixed', discount_value: '5' }).success).toBe(false);
    expect(promotionSchema.safeParse({ code: 'AB', discount_type: 'percentage', discount_value: 101 }).success).toBe(false);
  });

  it('el vencimiento 23:59 de Nueva York queda a las 04:59 UTC del día siguiente', async () => {
    const { localDateTimeToUTC } = await import('@/lib/date-utils');
    expect(localDateTimeToUTC('2026-12-31', '23:59', 'America/New_York')?.toISOString()).toBe('2027-01-01T04:59:00.000Z');
  });
});

describe('campaignSchema.recipient_filter', () => {
  const base = { subject: 'Hola', body: 'Mensaje' };

  it.each(['all', 'recent', 'inactive', 'vip', 'big_spenders'])('acepta el público %s', (filter) => {
    const result = campaignSchema.safeParse({ ...base, recipient_filter: filter });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.recipient_filter).toBe(filter);
  });

  it('default all', () => {
    const result = campaignSchema.safeParse(base);
    expect(result.success && result.data.recipient_filter).toBe('all');
  });

  it('rechaza un público desconocido', () => {
    expect(campaignSchema.safeParse({ ...base, recipient_filter: 'everyone' }).success).toBe(false);
  });
});

describe('big_spenders: el 20 % que más gastó (no un monto fijo)', () => {
  it('cuenta el 20 % del público, mínimo 1', async () => {
    const { topSpendersCount } = await import('@/lib/marketing/top-spenders');
    expect(topSpendersCount(0)).toBe(0);
    expect(topSpendersCount(1)).toBe(1);
    expect(topSpendersCount(4)).toBe(1);
    expect(topSpendersCount(10)).toBe(2);
    expect(topSpendersCount(1000)).toBe(200);
  });

  it('elige a los que más gastaron sin importar la moneda', async () => {
    const { pickTopSpenders } = await import('@/lib/marketing/top-spenders');
    // Pesos colombianos: con el corte viejo (>100) entraban los 10.
    const cop = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, total_spent: (i + 1) * 25_000 }));
    expect(pickTopSpenders(cop).map((c) => c.id)).toEqual(['c9', 'c8']);
  });

  it('usa el tamaño total del público aunque la consulta venga con límite', async () => {
    const { pickTopSpenders } = await import('@/lib/marketing/top-spenders');
    const top = Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, total_spent: 500 - i }));
    expect(pickTopSpenders(top, 15)).toHaveLength(3);
  });

  it('quien no gastó nada no entra', async () => {
    const { pickTopSpenders } = await import('@/lib/marketing/top-spenders');
    expect(pickTopSpenders([{ id: 'a', total_spent: 0 }, { id: 'b', total_spent: null }])).toEqual([]);
  });
});
