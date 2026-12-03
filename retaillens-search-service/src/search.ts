import { Client, errors, estypes } from '@elastic/elasticsearch';
import { Cursors } from './cursors.js';
import { Problem } from './errors.js';
import { Profiles, Preferences } from './profiles.js';
export type SearchParams = {
  q: string;
  retailer: string;
  limit: number;
  profileId?: string;
  personalized: boolean;
  brand?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  inStock?: boolean;
  bm25Only: boolean;
  cursor?: string;
};
export type Product = {
  schemaVersion?: 2;
  sourceAdapter?: 'mock-walmart-opd' | 'mock-amazon-creators' | 'mock-target-proposed';
  sourceContractVersion?: '0.1.0';
  id: string;
  retailer: string;
  name: string;
  category: string;
  [key: string]: unknown;
};
const term = (field: string, value: unknown): estypes.QueryDslQueryContainer => ({
  term: { [field]: value as string },
});
export function buildQuery(
  p: SearchParams,
  preferences?: Preferences,
  suggest = false,
): estypes.QueryDslQueryContainer {
  const filter: estypes.QueryDslQueryContainer[] = [term('retailer', p.retailer)];
  if (!suggest) {
    if (p.brand) filter.push(term('brand', p.brand));
    if (p.inStock !== undefined) filter.push(term('inStock', p.inStock));
    if (p.minPriceCents !== undefined || p.maxPriceCents !== undefined)
      filter.push({ range: { priceCents: { gte: p.minPriceCents, lte: p.maxPriceCents } } });
  }
  const lexical: estypes.QueryDslQueryContainer = !p.q
    ? { match_all: {} }
    : suggest
      ? {
          multi_match: {
            query: p.q,
            type: 'bool_prefix',
            fields: ['phrase', 'phrase._2gram', 'phrase._3gram'],
            operator: 'and',
          },
        }
      : {
          multi_match: {
            query: p.q,
            type: 'cross_fields',
            fields: ['name^5', 'category^3', 'brand^2', 'description'],
            operator: 'and',
          },
        };
  const query: estypes.QueryDslQueryContainer = {
    bool: {
      filter,
      must: [lexical],
      ...(!suggest && p.q
        ? { should: [{ match_phrase: { name: { query: p.q, boost: 2 } } }] }
        : {}),
    },
  };
  if (p.bm25Only) return query;
  const functions: estypes.QueryDslFunctionScoreContainer[] = [
    { weight: 1 },
    suggest
      ? {
          field_value_factor: { field: 'popularity', modifier: 'log1p', missing: 0 },
          weight: 0.015,
        }
      : { field_value_factor: { field: 'popularity', factor: 0.00005, missing: 0 } },
  ];
  if (preferences) {
    for (const [field, values] of Object.entries({
      department: preferences.departments,
      interests: preferences.interests,
      styles: preferences.styles,
      brand: preferences.brands,
      color: preferences.colors,
    }))
      if (values.length) functions.push({ filter: { terms: { [field]: values } }, weight: 0.12 });
    if (!suggest && (preferences.minPriceCents !== null || preferences.maxPriceCents !== null))
      functions.push({
        filter: {
          range: {
            priceCents: {
              gte: preferences.minPriceCents ?? undefined,
              lte: preferences.maxPriceCents ?? undefined,
            },
          },
        },
        weight: 0.08,
      });
  }
  // Multiply lexical score by 1..1.35; preferences cannot add nonmatching candidates.
  return {
    function_score: {
      query,
      functions,
      score_mode: 'sum',
      boost_mode: 'multiply',
      max_boost: 1.35,
    },
  };
}
export class Search {
  constructor(
    public es: Client,
    private profiles: Profiles,
    private cursors = new Cursors(),
    private ttl = Number(process.env.CURSOR_TTL_SECONDS || 120),
  ) {}
  async search(p: SearchParams) {
    const profile =
      p.personalized && p.profileId ? await this.profiles.get(p.profileId) : undefined;
    const { cursor, ...parameters } = p;
    const binding = this.cursors.binding([parameters, profile?.revision ?? 0]);
    const state = cursor ? this.cursors.decode(cursor, binding) : undefined;
    let pit = state?.pit;
    let close = true;
    try {
      pit ??= (
        await this.es.openPointInTime({
          index: process.env.CATALOG_INDEX || 'products-read',
          keep_alive: `${this.ttl}s`,
        })
      ).id;
      const result = await this.es.search<Product>({
        size: p.limit,
        timeout: '5s',
        allow_partial_search_results: false,
        track_total_hits: !state,
        pit: { id: pit, keep_alive: `${this.ttl}s` },
        query: buildQuery(p, profile?.preferences),
        sort: p.q
          ? [{ _score: { order: 'desc' } }, { id: 'asc' }]
          : [{ popularity: 'desc' }, { id: 'asc' }],
        ...(state ? { search_after: state.sort } : {}),
      });
      pit = result.pit_id ?? pit;
      if (result.timed_out || result._shards.failed)
        throw new Problem(503, 'SEARCH_INCOMPLETE', 'Search could not complete; retry');
      const total =
        state?.total ??
        (typeof result.hits.total === 'number'
          ? result.hits.total
          : (result.hits.total?.value ?? 0));
      const hits = result.hits.hits,
        offset = (state?.offset ?? 0) + hits.length;
      let nextCursor: string | null = null;
      if (offset < total && hits.length) {
        nextCursor = this.cursors.encode({
          pit,
          sort: hits.at(-1)!.sort!,
          total,
          binding,
          offset,
          expiresAt: Date.now() + this.ttl * 1000,
        });
        close = false;
      }
      return { items: hits.map((h) => h._source!), total, nextCursor, tookMs: result.took };
    } catch (e) {
      if (e instanceof errors.ResponseError && e.statusCode === 404) {
        if (state)
          throw new Problem(410, 'CURSOR_EXPIRED', 'Search session expired; restart search');
        throw new Problem(503, 'CATALOG_UNAVAILABLE', 'Catalog not indexed; run the data pipeline');
      }
      throw e;
    } finally {
      if (close && pit) await this.es.closePointInTime({ id: pit }).catch(() => {});
    }
  }
  async suggestions(p: SearchParams) {
    if (!p.q) return { queries: [], products: [] };
    const profile =
      p.personalized && p.profileId ? await this.profiles.get(p.profileId) : undefined;
    const result = await this.es.search<{ phrase: string }>({
      index: process.env.SUGGEST_INDEX || 'suggestions-read',
      size: 8,
      timeout: '2s',
      allow_partial_search_results: false,
      query: buildQuery(p, profile?.preferences, true),
      sort: [{ _score: { order: 'desc' } }, { id: 'asc' }],
    });
    if (result.timed_out || result._shards.failed)
      throw new Problem(503, 'SEARCH_INCOMPLETE', 'Suggestions unavailable');
    return { queries: result.hits.hits.map((h) => h._source!.phrase), products: [] };
  }
}
