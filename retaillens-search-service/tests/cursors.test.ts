import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Cursors } from '../src/cursors.js';
import { buildApp } from '../src/app.js';
test('cursor rejects tampering, parameter mismatch and expiry', () => {
  const c = new Cursors();
  const state = {
    pit: 'pit',
    sort: [1.5, 'id'],
    total: 42,
    offset: 24,
    binding: 'binding',
    expiresAt: Date.now() + 10000,
  };
  const token = c.encode(state);
  assert.deepEqual(c.decode(token, 'binding'), state);
  assert.throws(() => c.decode(token + 'x', 'binding'));
  assert.throws(() => c.decode(token, 'other'), { code: 'CURSOR_MISMATCH' });
  assert.throws(() => c.decode(c.encode({ ...state, expiresAt: 1 }), 'binding'), {
    code: 'CURSOR_EXPIRED',
  });
});
test('API validates inputs before dependency access and emits request IDs', async () => {
  const app = await buildApp();
  try {
    for (const url of [
      '/api/v1/search?retailer=nike',
      '/api/v1/search?retailer=walmart&limit=101',
      '/api/v1/search?retailer=walmart&minPriceCents=10&maxPriceCents=1',
      '/api/v1/search?retailer=walmart&dsl=anything',
    ]) {
      const response = await app.inject(url);
      assert.equal(response.statusCode, 400);
      assert.equal(response.json().error.code, 'INVALID_INPUT');
      assert.ok(response.headers['x-request-id']);
    }
    const response = await app.inject({
      method: 'PUT',
      url: '/api/v1/profiles/test',
      payload: {
        departments: [],
        interests: Array(21).fill('running'),
        styles: [],
        brands: [],
        colors: [],
      },
    });
    assert.equal(response.statusCode, 400);
  } finally {
    await app.close();
  }
});

test('cursor bindings ignore query parameter insertion order', () => {
  const c = new Cursors();
  assert.equal(
    c.binding({ q: 'shoes', retailer: 'walmart' }),
    c.binding({ retailer: 'walmart', q: 'shoes' }),
  );
});
