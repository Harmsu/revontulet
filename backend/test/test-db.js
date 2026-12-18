// Testikanta: käynnistää kertakäyttöisen Postgresin (tai käyttää TEST_DATABASE_URL:ää),
// nollaa skeeman ja ajaa migraatiot alusta.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { runMigrations } from '../src/migrate.js';
import { assertTestDatabase } from './env.js';

export async function startTestDb(env) {
  const url = env.TEST_DATABASE_URL;
  assertTestDatabase(url);
  let embedded = null;
  if (env.TEST_PG_EMBEDDED !== 'false') {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    const u = new URL(url);
    if (await portInUse(Number(u.port))) {
      throw new Error(`Testikannan portti ${u.port} on jo käytössä. Onko edellisen testiajon `
        + 'postgres.exe jäänyt käyntiin? Pysäytä se tai vaihda portti (.env.test).');
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'revontulet-test-pg-'));
    embedded = new EmbeddedPostgres({
      databaseDir: dir, user: u.username, password: u.password, port: Number(u.port),
      persistent: false, onLog: () => {},
      // PG 18: ilman erillisiä I/O-prosesseja, jotka jäivät Windowsissa orvoiksi pitämään porttia
      postgresFlags: ['-c', 'io_method=sync'],
      initdbFlags: ['--encoding=UTF8', '--locale=C'], // Windowsin oletus olisi WIN1252
    });
    await embedded.initialise();
    await embedded.start();
    await embedded.createDatabase(u.pathname.slice(1));
  }
  await resetSchema(url);
  return { url, stop: async () => { if (embedded) await embedded.stop(); } };
}

export async function resetSchema(url) {
  assertTestDatabase(url);
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await runMigrations(pool, () => {});
  } finally {
    await pool.end();
  }
}

// Palauttaa datan migraation jälkeiseen tilaan: vain Oulu (aktiivinen) ja oletusasetukset
export async function resetData(url) {
  assertTestDatabase(url);
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await pool.query(`
      TRUNCATE sightings, locations RESTART IDENTITY;
      INSERT INTO locations (name, lat, lon, is_active) VALUES ('Oulu', 65.01236, 25.46816, true);
      DELETE FROM settings; INSERT INTO settings (id) VALUES (1);`);
  } finally {
    await pool.end();
  }
}

function portInUse(port) {
  return new Promise(resolve => {
    const s = net.connect(port, '127.0.0.1');
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
  });
}
