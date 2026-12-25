import { describe, expect, it } from 'vitest';
import { getStoreOverrides } from '@/lib/store-overrides';

describe('tienda de demostración (Harbor Diner)', () => {
  it('queda fuera de Google y no se pausa sola', () => {
    expect(getStoreOverrides('harbor-diner')).toMatchObject({ noindex: true, demoStore: true });
  });
  it('ningún cliente real queda marcado como demostración', () => {
    expect(getStoreOverrides('buccaneer').demoStore).toBeUndefined();
    expect(getStoreOverrides('una-tienda-cualquiera').demoStore).toBeUndefined();
  });
});
