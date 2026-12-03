import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
const enabled = process.env.RUN_ES_INTEGRATION === 'true';
test(
  'real Elasticsearch: count, retailer isolation, stable cursors, filters and expiry',
  { skip: !enabled },
  async () => {
    const app = await buildApp({ ttl: 1 });
    try {
      const query = '/api/v1/search?q=cilantro&retailer=walmart&limit=24';
      let response = await app.inject(query);
      assert.equal(response.statusCode, 200, response.body);
      let page = response.json();
      const total = page.total;
      assert.ok(total > 24);
      const seen = new Set();
      let firstCursor = page.nextCursor;
      for (;;) {
        assert.equal(page.total, total);
        for (const p of page.items) {
          assert.equal(p.retailer, 'walmart');
          assert.equal(p.category, 'grocery');
          assert.ok(!seen.has(p.id));
          seen.add(p.id);
        }
        if (!page.nextCursor) break;
        response = await app.inject(query + '&cursor=' + encodeURIComponent(page.nextCursor));
        assert.equal(response.statusCode, 200, response.body);
        page = response.json();
      }
      assert.equal(seen.size, total);
      firstCursor = (await app.inject(query)).json().nextCursor;
      const mismatch = await app.inject(
        '/api/v1/search?q=cilantro&retailer=target&limit=24&cursor=' +
          encodeURIComponent(firstCursor),
      );
      assert.equal(mismatch.statusCode, 400);
      await new Promise((resolve) => setTimeout(resolve, 1100));
      const expired = await app.inject(query + '&cursor=' + encodeURIComponent(firstCursor));
      assert.equal(expired.statusCode, 410);
      assert.equal(expired.json().error.code, 'CURSOR_EXPIRED');
      const filtered = await app.inject(
        '/api/v1/search?retailer=target&inStock=true&maxPriceCents=2000',
      );
      assert.equal(filtered.statusCode, 200, filtered.body);
      assert.ok(
        filtered
          .json()
          .items.every(
            (p: { retailer: string; inStock: boolean; priceCents: number }) =>
              p.retailer === 'target' && p.inStock && p.priceCents <= 2000,
          ),
      );
    } finally {
      await app.close();
    }
  },
);
test(
  'PostgreSQL profiles persist, alter ranking, respect query intent and invalidate cursors',
  { skip: !enabled },
  async () => {
    const app = await buildApp();
    const id = 'integration-' + randomUUID();
    const query = '/api/v1/search?q=shoes&retailer=walmart';
    const payload = {
      displayName: 'Test',
      departments: ['men'],
      interests: ['running'],
      styles: [],
      brands: [],
      colors: [],
      minPriceCents: null,
      maxPriceCents: null,
    };
    try {
      const saved = await app.inject({ method: 'PUT', url: '/api/v1/profiles/' + id, payload });
      assert.equal(saved.statusCode, 200, saved.body);
      const restored = await app.inject('/api/v1/profiles/' + id);
      assert.deepEqual(restored.json(), saved.json());
      const base = await app.inject(query),
        personal = await app.inject(query + '&profileId=' + id);
      assert.equal(personal.statusCode, 200, personal.body);
      assert.notDeepEqual(
        base.json().items.map((p: { id: string }) => p.id),
        personal.json().items.map((p: { id: string }) => p.id),
      );
      const strict = await app.inject(
        '/api/v1/search?q=dress%20shoes&retailer=walmart&profileId=' + id,
      );
      assert.ok(strict.json().items.length);
      assert.ok(strict.json().items.every((p: { name: string }) => p.name.includes('dress shoes')));
      const suggestionBaseline = await app.inject('/api/v1/suggestions?q=shoe&retailer=walmart');
      const suggestionPersonal = await app.inject(
        '/api/v1/suggestions?q=shoe&retailer=walmart&profileId=' + id,
      );
      assert.notDeepEqual(suggestionPersonal.json().queries, suggestionBaseline.json().queries);
      const anonymous = await app.inject(query + '&profileId=' + id + '&personalized=false');
      assert.deepEqual(anonymous.json().items, base.json().items);
      await app.inject({
        method: 'PUT',
        url: '/api/v1/profiles/' + id,
        payload: { ...payload, interests: ['yoga'] },
      });
      const stale = await app.inject(
        query + '&profileId=' + id + '&cursor=' + encodeURIComponent(personal.json().nextCursor),
      );
      assert.equal(stale.statusCode, 400);
      const suggestions = await app.inject(
        '/api/v1/suggestions?q=shoe&retailer=walmart&profileId=' + id,
      );
      assert.equal(suggestions.statusCode, 200, suggestions.body);
      assert.ok(suggestions.json().queries.length);
      assert.deepEqual(suggestions.json().products, []);
    } finally {
      await app.inject({ method: 'DELETE', url: '/api/v1/profiles/' + id });
      const missing = await app.inject('/api/v1/profiles/' + id);
      assert.equal(missing.statusCode, 404);
      await app.close();
    }
  },
);

test(
  'anonymous searches work when profile storage is unreachable',
  { skip: !enabled },
  async () => {
    const original = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://unavailable:unavailable@localhost:1/unavailable';
    const app = await buildApp();
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
    try {
      const response = await app.inject(
        '/api/v1/search?q=cilantro&retailer=walmart&personalized=false&profileId=ignored',
      );
      assert.equal(response.statusCode, 200, response.body);
      assert.ok(response.json().total > 0);
    } finally {
      await app.close();
    }
  },
);
