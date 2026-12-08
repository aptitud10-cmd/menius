import { describe, it, expect } from 'vitest';
import { addressKey } from '@/lib/orders/address-key';

describe('addressKey (notas de entrada)', () => {
  it('misma puerta escrita distinto → misma clave', () => {
    const a = addressKey('39-15 111th St, Apt 3B, Corona, NY 11368, USA');
    const b = addressKey('39-15 111TH ST  apt 3b corona ny 11368');
    expect(a).toBe('39 15 111th st apt 3b corona ny 11368');
    expect(b).toBe(a);
  });
  it('sin acentos', () => {
    expect(addressKey('Calle Peñón 12, Bogotá')).toBe('calle penon 12 bogota');
  });
  it('otro apartamento → otra clave', () => {
    expect(addressKey('39-15 111th St Apt 3B')).not.toBe(addressKey('39-15 111th St Apt 4A'));
  });
  it('vacía o demasiado corta → null', () => {
    expect(addressKey(null)).toBeNull();
    expect(addressKey(' , ')).toBeNull();
  });
});
