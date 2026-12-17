import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ client: undefined as object | undefined, order: [] as string[] }));

vi.mock('@sentry/nextjs', () => ({
  getClient: () => state.client,
  setTag: (k: string, v: string) => state.order.push(`tag:${k}=${v}`),
  flush: async () => { state.order.push('flush'); return true; },
}));

// La config real llama Sentry.init si hay DSN; acá el import "arranca" el cliente.
vi.mock('../../sentry.server.config', () => {
  state.order.push('init');
  state.client = {};
  return {};
});

describe('sentry-server', () => {
  beforeEach(() => {
    state.order.length = 0;
  });

  it('sin cliente: lo arranca, captura y espera el envío, en ese orden', async () => {
    const { reportOnServer, serverSentryState } = await import('@/lib/sentry-server');
    expect(serverSentryState()).toBe('off');

    let resolveDone: () => void = () => {};
    const done = new Promise<void>((r) => { resolveDone = r; });
    reportOnServer(() => { state.order.push('capture'); });
    // afterResponse no expone la promesa: se espera a que aparezca el flush.
    const wait = setInterval(() => { if (state.order.includes('flush')) { clearInterval(wait); resolveDone(); } }, 1);
    await done;

    expect(state.order).toEqual(['init', 'tag:sentry_init=lazy', 'capture', 'flush']);
    expect(serverSentryState()).toBe('lazy');
  });
});
