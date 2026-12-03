import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Problem } from './errors.js';
export type CursorState = {
  pit: string;
  sort: (string | number | boolean | null)[];
  total: number;
  binding: string;
  expiresAt: number;
  offset: number;
};
export class Cursors {
  private key = randomBytes(32);
  binding(params: unknown): string {
    return createHash('sha256')
      .update(
        JSON.stringify(params, (_key, value) =>
          value && typeof value === 'object' && !Array.isArray(value)
            ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
            : value,
        ),
      )
      .digest('hex');
  }
  encode(state: CursorState): string {
    const body = Buffer.from(JSON.stringify(state)).toString('base64url');
    return body + '.' + this.sign(body).toString('base64url');
  }
  decode(token: string, binding: string): CursorState {
    try {
      if (token.length > 16000) throw new Error();
      const [body, signature, ...extra] = token.split('.');
      if (!body || !signature || extra.length) throw new Error();
      const received = Buffer.from(signature, 'base64url'),
        expected = this.sign(body);
      if (received.length !== expected.length || !timingSafeEqual(received, expected))
        throw new Error();
      const state: CursorState = JSON.parse(Buffer.from(body, 'base64url').toString());
      if (
        !state.pit ||
        !Array.isArray(state.sort) ||
        !Number.isSafeInteger(state.total) ||
        !Number.isSafeInteger(state.offset) ||
        !Number.isSafeInteger(state.expiresAt)
      )
        throw new Error();
      if (state.expiresAt <= Date.now())
        throw new Problem(410, 'CURSOR_EXPIRED', 'Search session expired; restart search');
      if (state.binding !== binding)
        throw new Problem(400, 'CURSOR_MISMATCH', 'Search parameters changed; restart search');
      return state;
    } catch (e) {
      if (e instanceof Problem) throw e;
      throw new Problem(400, 'INVALID_CURSOR', 'Invalid cursor; restart search');
    }
  }
  private sign(body: string): Buffer {
    return createHmac('sha256', this.key).update(body).digest();
  }
}
