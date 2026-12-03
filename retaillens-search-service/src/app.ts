import Fastify, { LogController } from 'fastify';
import cors from '@fastify/cors';
import { Client } from '@elastic/elasticsearch';
import { randomUUID } from 'node:crypto';
import { Problem } from './errors.js';
import { Profiles, Preferences } from './profiles.js';
import { Search, SearchParams } from './search.js';
const profileId = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' };
const list = {
  type: 'array',
  maxItems: 20,
  uniqueItems: true,
  items: { type: 'string', minLength: 1, maxLength: 60, pattern: '\\S' },
};
const price = { type: ['integer', 'null'], minimum: 0, maximum: 2147483647 };
const searchSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['retailer'],
  properties: {
    q: { type: 'string', maxLength: 200, default: '' },
    retailer: { type: 'string', enum: ['walmart', 'amazon', 'target'] },
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 24 },
    cursor: { type: 'string', minLength: 1, maxLength: 16000 },
    profileId,
    personalized: { type: 'boolean', default: true },
    brand: { type: 'string', maxLength: 100 },
    minPriceCents: { type: 'integer', minimum: 0, maximum: 2147483647 },
    maxPriceCents: { type: 'integer', minimum: 0, maximum: 2147483647 },
    inStock: { type: 'boolean' },
    bm25Only: { type: 'boolean', default: false },
  },
};
export async function buildApp(options: { logger?: boolean; ttl?: number } = {}) {
  const app = Fastify({
    logger: options.logger ?? false,
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: () => randomUUID(),
    bodyLimit: 16384,
    ajv: { customOptions: { removeAdditional: false } },
  });
  const es = new Client({
    node: process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
    ...(process.env.ELASTICSEARCH_PASSWORD
      ? {
          auth: {
            username: process.env.ELASTICSEARCH_USERNAME || 'elastic',
            password: process.env.ELASTICSEARCH_PASSWORD,
          },
        }
      : {}),
    requestTimeout: 10000,
    maxRetries: 1,
  });
  const profiles = new Profiles();
  const search = new Search(es, profiles, undefined, options.ttl);
  await app.register(cors, {
    origin: (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:5173').split(','),
    methods: ['GET', 'PUT', 'DELETE'],
    exposedHeaders: ['X-Request-ID'],
  });
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Request-ID', request.id);
  });
  app.setErrorHandler((error, request, reply) => {
    const e = error as Error & { validation?: unknown; statusCode?: number };
    const problem =
      e instanceof Problem
        ? e
        : e.validation || (e.statusCode !== undefined && e.statusCode >= 400 && e.statusCode < 500)
          ? new Problem(
              e.statusCode ?? 400,
              'INVALID_INPUT',
              'Invalid request parameters or profile',
            )
          : new Problem(
              503,
              'SERVICE_UNAVAILABLE',
              'Search dependencies unavailable; retry shortly',
            );
    // Log only a code and request ID: query strings and preference payloads stay out of logs.
    if (problem.status >= 500)
      request.log.error({ code: problem.code, requestId: request.id }, 'Request failed');
    reply
      .status(problem.status)
      .send({ error: { code: problem.code, message: problem.message, requestId: request.id } });
  });
  app.setNotFoundHandler((request, reply) =>
    reply
      .code(404)
      .send({ error: { code: 'NOT_FOUND', message: 'Route not found', requestId: request.id } }),
  );
  app.get('/actuator/health', async (_, reply) => {
    try {
      await es.ping();
      return { status: 'UP' };
    } catch {
      reply.code(503);
      return { status: 'DOWN' };
    }
  });
  const normalize = (p: SearchParams) => {
    p.q = p.q.trim().toLowerCase();
    if (
      p.minPriceCents !== undefined &&
      p.maxPriceCents !== undefined &&
      p.minPriceCents > p.maxPriceCents
    )
      throw new Problem(400, 'INVALID_INPUT', 'Minimum price exceeds maximum');
    return p;
  };
  app.get<{ Querystring: SearchParams }>(
    '/api/v1/search',
    { schema: { querystring: searchSchema } },
    async (request) => search.search(normalize(request.query)),
  );
  app.get<{ Querystring: SearchParams }>(
    '/api/v1/suggestions',
    { schema: { querystring: searchSchema } },
    async (request) => search.suggestions(normalize(request.query)),
  );
  const params = {
    type: 'object',
    required: ['id'],
    properties: { id: profileId },
    additionalProperties: false,
  };
  app.get<{ Params: { id: string } }>(
    '/api/v1/profiles/:id',
    { schema: { params } },
    async (request) => profiles.get(request.params.id),
  );
  app.put<{ Params: { id: string }; Body: Preferences }>(
    '/api/v1/profiles/:id',
    {
      schema: {
        params,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['departments', 'interests', 'styles', 'brands', 'colors'],
          properties: {
            displayName: { type: 'string', maxLength: 80, default: '' },
            departments: list,
            interests: list,
            styles: list,
            brands: list,
            colors: list,
            minPriceCents: { ...price, default: null },
            maxPriceCents: { ...price, default: null },
          },
        },
      },
    },
    async (request) => {
      const p = request.body;
      if (p.minPriceCents !== null && p.maxPriceCents !== null && p.minPriceCents > p.maxPriceCents)
        throw new Problem(400, 'INVALID_INPUT', 'Minimum price exceeds maximum');
      return profiles.save(request.params.id, p);
    },
  );
  app.delete<{ Params: { id: string } }>(
    '/api/v1/profiles/:id',
    { schema: { params } },
    async (request) => {
      await profiles.delete(request.params.id);
      return { deleted: true };
    },
  );
  app.addHook('onClose', async () => {
    await Promise.all([es.close(), profiles.close()]);
  });
  return app;
}
