import pg from 'pg';
import 'dotenv/config';

const { Pool, types } = pg;

// NUMERIC -> number (sarakkeet ovat pieniä: koordinaatit, kynnykset, pilvisyys)
types.setTypeParser(1700, v => (v === null ? null : parseFloat(v)));

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 5,
});

// Joutilaan yhteyden katkeaminen (esim. tietokantapalvelimen uudelleenkäynnistys) ei saa kaataa
// prosessia: pool hylkää rikkinäisen yhteyden ja avaa seuraavalla kyselyllä uuden.
pool.on('error', err => console.error('Tietokantayhteys katkesi:', err.code || err.message));

export const query = (text, params) => pool.query(text, params);

// Transaktio: fn(client), ROLLBACK virheessä
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
