import { describe, it, expect } from 'vitest';
import { uniqueProducts, request, ApiError } from './api';
import type { Page, Product } from './api';
describe('catalog client', () => {
  it('deduplicates IDs across cursor pages while retaining order', () => {
    const a = { id: 'a' } as Product,
      b = { id: 'b' } as Product;
    expect(
      uniqueProducts([{ items: [a], total: 2 } as Page, { items: [a, b], total: 2 } as Page]).map(
        (p) => p.id,
      ),
    ).toEqual(['a', 'b']);
  });
  it('preserves server error codes for explicit cursor restart', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ error: { code: 'CURSOR_EXPIRED', message: 'Search session expired' } }),
        { status: 410 },
      );
    try {
      await expect(request('/search')).rejects.toMatchObject({
        status: 410,
        code: 'CURSOR_EXPIRED',
      });
      await expect(request('/search')).rejects.toBeInstanceOf(ApiError);
    } finally {
      globalThis.fetch = original;
    }
  });
});
