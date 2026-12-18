// API-testien apurit. Ympäristö on asetettu vitest.config.js:ssä ennen sovelluksen tuontia.
import request from 'supertest';
import app from '../src/app.js';
import { pool } from '../src/db.js';
import { clearCache } from '../src/sources/cache.js';
import { fixtureOverrides } from '../src/sources/http.js';
import { resetData } from './test-db.js';

export { app, pool, fixtureOverrides };
export const api = () => request(app);

export async function reset() {
  await resetData(process.env.DATABASE_URL);
  clearCache();
  fixtureOverrides.clear();
}

let cachedToken = null;
export async function token() {
  if (cachedToken) return cachedToken;
  const res = await api().post('/api/auth/login')
    .send({ username: process.env.TEST_USERNAME, password: process.env.TEST_PASSWORD });
  if (res.status !== 200) throw new Error(`Kirjautuminen epäonnistui: ${res.status}`);
  cachedToken = res.body.token;
  return cachedToken;
}

// Kirjautuneet pyynnöt: authed().get('/api/...')
export async function authed() {
  const t = await token();
  const r = api();
  const wrap = m => (path) => r[m](path).set('Authorization', `Bearer ${t}`);
  return { get: wrap('get'), post: wrap('post'), put: wrap('put'), delete: wrap('delete') };
}

export const countRows = async table => Number((await pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count);
