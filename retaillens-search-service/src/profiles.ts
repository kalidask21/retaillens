import pg from 'pg';
import { Problem } from './errors.js';
export type Preferences = {
  displayName: string;
  departments: string[];
  interests: string[];
  styles: string[];
  brands: string[];
  colors: string[];
  minPriceCents: number | null;
  maxPriceCents: number | null;
};
export type Profile = { id: string; revision: number; preferences: Preferences };
export class Profiles {
  private pool: pg.Pool;
  private ready: Promise<void> | undefined;
  constructor(
    url = process.env.DATABASE_URL ||
      'postgresql://retaillens:local_dev_only_change_me@localhost:5432/retaillens',
  ) {
    this.pool = new pg.Pool({
      connectionString: url,
      max: 5,
      connectionTimeoutMillis: 3000,
      statement_timeout: 3000,
    });
    this.pool.on('error', () => {});
  }
  private async initialize() {
    this.ready ??= this.pool
      .query(
        'CREATE TABLE IF NOT EXISTS demo_profiles (id varchar(64) PRIMARY KEY, revision bigint NOT NULL, preferences jsonb NOT NULL)',
      )
      .then(() => {})
      .catch((e) => {
        this.ready = undefined;
        throw e;
      });
    await this.ready;
  }
  async get(id: string): Promise<Profile> {
    await this.initialize();
    const result = await this.pool.query(
      'SELECT revision,preferences FROM demo_profiles WHERE id=$1',
      [id],
    );
    if (!result.rowCount) throw new Problem(404, 'PROFILE_NOT_FOUND', 'Demo profile not found');
    return {
      id,
      revision: Number(result.rows[0].revision),
      preferences: result.rows[0].preferences,
    };
  }
  async save(id: string, preferences: Preferences): Promise<Profile> {
    await this.initialize();
    const result = await this.pool.query(
      'INSERT INTO demo_profiles(id,revision,preferences) VALUES ($1,1,$2::jsonb) ON CONFLICT(id) DO UPDATE SET revision=demo_profiles.revision+1,preferences=excluded.preferences RETURNING revision',
      [id, JSON.stringify(preferences)],
    );
    return { id, revision: Number(result.rows[0].revision), preferences };
  }
  async delete(id: string) {
    await this.initialize();
    await this.pool.query('DELETE FROM demo_profiles WHERE id=$1', [id]);
  }
  async close() {
    await this.pool.end();
  }
}
