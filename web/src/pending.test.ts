import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSent, sendOperation } from './pending.ts';

const SENT = { key: 'key-1', amount: '10', description: 'coffee' };
const SLOT = 'pending-operation:alice:spend';

let items: Map<string, string>;

beforeEach(() => {
  items = new Map();
  vi.stubGlobal('sessionStorage', {
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => void items.set(name, value),
    removeItem: (name: string) => void items.delete(name),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function answer(status: number, body: unknown) {
  return async () => new Response(JSON.stringify(body), { status });
}

const saved = answer(201, { id: '1' });
const insufficient = answer(422, { code: 'INSUFFICIENT_BALANCE', message: 'Insufficient.' });
const conflict = answer(409, { code: 'IDEMPOTENCY_CONFLICT', message: 'Conflict.' });
const serverError = answer(500, {});
const lost = async (): Promise<Response> => {
  throw new TypeError('connection reset');
};

const send = (sent = SENT) => sendOperation('alice', 'spend', sent);

describe('sendOperation', () => {
  it('saves the operation before the request leaves', async () => {
    let storedDuringRequest;
    vi.stubGlobal('fetch', async () => {
      storedDuringRequest = loadSent('alice', 'spend');
      return saved();
    });

    await send();

    expect(storedDuringRequest).toEqual(SENT);
  });

  it.each([
    ['success', saved],
    ['insufficient', insufficient],
    ['rejected', conflict],
  ])('removes it on %s', async (outcome, fetch) => {
    vi.stubGlobal('fetch', fetch);

    expect((await send()).outcome).toBe(outcome);
    expect(items.size).toBe(0);
  });

  it.each([
    ['a server error', serverError],
    ['a lost response', lost],
  ])('keeps it after %s', async (_, fetch) => {
    vi.stubGlobal('fetch', fetch);

    expect((await send()).outcome).toBe('unknown');
    expect(loadSent('alice', 'spend')).toEqual(SENT);
  });

  it('keeps one operation per user and per kind', async () => {
    vi.stubGlobal('fetch', lost);

    await send();

    expect(loadSent('alice', 'grant')).toBeNull();
    expect(loadSent('bob', 'spend')).toBeNull();
  });

  it('does not remove a newer operation when an older request finishes late', async () => {
    const newer = { key: 'key-2', amount: '7', description: '' };
    vi.stubGlobal('fetch', async () => {
      items.set(SLOT, JSON.stringify(newer));
      return saved();
    });

    await send();

    expect(loadSent('alice', 'spend')).toEqual(newer);
  });

  it('says when a retry found the first attempt had worked', async () => {
    vi.stubGlobal('fetch', answer(200, { id: '1' }));

    expect((await send()).message).toBe(
      'Spent 10 tokens. The first attempt had worked; it was applied once.',
    );
  });
});

describe('storage that is missing or broken', () => {
  const broken = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('full');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };

  it.each([
    ['missing', undefined],
    ['throwing', broken],
  ])('still sends when storage is %s', async (_, storage) => {
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('fetch', saved);

    expect(loadSent('alice', 'spend')).toBeNull();
    expect((await send()).outcome).toBe('success');
  });

  it.each([
    'not json',
    'null',
    '42',
    '[]',
    '{}',
    JSON.stringify({ ...SENT, key: '' }),
    JSON.stringify({ ...SENT, key: 'k'.repeat(256) }),
    JSON.stringify({ ...SENT, key: 'ключ' }),
    JSON.stringify({ ...SENT, amount: 10 }),
    JSON.stringify({ ...SENT, amount: '-1' }),
    JSON.stringify({ ...SENT, description: null }),
    JSON.stringify({ ...SENT, description: 'd'.repeat(201) }),
  ])('ignores and clears the corrupt entry %s', (entry) => {
    items.set(SLOT, entry);

    expect(loadSent('alice', 'spend')).toBeNull();
    expect(items.size).toBe(0);
  });
});
