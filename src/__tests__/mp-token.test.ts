import { describe, it, expect, beforeAll } from 'vitest';
import { openMpAccessToken, sealMpAccessToken } from '@/lib/crypto/mp-token';

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = process.env.SECRETS_ENCRYPTION_KEY || 'test-only-key';
});

describe('token de Mercado Pago cifrado', () => {
  it('se guarda cifrado y se abre igual', () => {
    const sealed = sealMpAccessToken('  APP_USR-123  ');
    expect(sealed).toMatch(/^v1:/);
    expect(sealed).not.toContain('APP_USR');
    expect(openMpAccessToken(sealed)).toBe('APP_USR-123');
  });

  it('vacío borra el token', () => {
    expect(sealMpAccessToken('')).toBeNull();
    expect(sealMpAccessToken('   ')).toBeNull();
    expect(openMpAccessToken(null)).toBe('');
  });

  it('un token viejo en claro se sigue leyendo', () => {
    expect(openMpAccessToken('APP_USR-viejo')).toBe('APP_USR-viejo');
  });

  it('un cifrado alterado no se acepta', () => {
    const sealed = sealMpAccessToken('APP_USR-123')!;
    const broken = sealed.slice(0, -2) + (sealed.endsWith('00') ? '11' : '00');
    expect(() => openMpAccessToken(broken)).toThrow();
  });
});
