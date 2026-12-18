// Revontulipäiväkirja. Tallennettaessa liitetään avaruussään snapshot ja pilvisyys;
// muokkaus ei ylikirjoita niitä.
import { Router } from 'express';
import { query } from '../db.js';
import { getSettings, getActiveLocation } from '../data.js';
import { spaceSnapshot, cloudSnapshot } from '../snapshot.js';
import { id, optionalId, note, number, bool, timestamp, has, bad, notFound } from '../validate.js';

export const sightingsRouter = Router();

export const SKY_VALUES = ['selkea', 'puolipilvinen', 'pilvinen'];
const FUTURE_TOLERANCE_MS = 10 * 60 * 1000;

function observedAt(value) {
  const d = timestamp(value, 'Havaintoaika');
  if (d.getTime() > Date.now() + FUTURE_TOLERANCE_MS) throw bad('Havaintoaika ei voi olla tulevaisuudessa');
  return d;
}

function sky(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!SKY_VALUES.includes(value)) throw bad('Taivas: virheellinen arvo');
  return value;
}

function intensity(value) {
  return number(value, 'Voimakkuus', { min: 1, max: 5, int: true, optional: true });
}

// Sijainti kopioidaan riville, jotta havainto säilyy vaikka sijainti poistetaan tai nimetään uudelleen
async function locationFor(locationId) {
  if (locationId === null) {
    const active = await getActiveLocation();
    if (!active) throw bad('Sijainti puuttuu');
    return active;
  }
  const { rows } = await query('SELECT * FROM locations WHERE id = $1', [locationId]);
  if (!rows.length) throw bad('Sijaintia ei löydy');
  return rows[0];
}

sightingsRouter.get('/', async (req, res) => {
  const { seen } = req.query;
  if (seen !== undefined && seen !== 'true' && seen !== 'false') throw bad('seen: true tai false');
  const { rows } = await query(
    `SELECT * FROM sightings WHERE ($1::boolean IS NULL OR seen = $1) ORDER BY observed_at DESC, id DESC`,
    [seen === undefined ? null : seen === 'true']
  );
  res.json(rows);
});

// Yhteenveto: määrä, näkyi-osuus ja Bz:n ja nopeuden mediaanit näkyi / ei näkynyt
sightingsRouter.get('/stats', async (_req, res) => {
  const { rows } = await query(`
    SELECT seen, count(*)::int AS count,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY (space_snapshot->>'bz_nt')::float8) AS median_bz,
      count(space_snapshot->>'bz_nt')::int AS n_bz,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY (space_snapshot->>'speed_kms')::float8) AS median_speed,
      count(space_snapshot->>'speed_kms')::int AS n_speed
    FROM sightings GROUP BY seen`);
  const empty = { count: 0, median_bz: null, n_bz: 0, median_speed: null, n_speed: 0 };
  const pick = v => {
    const r = rows.find(x => x.seen === v);
    return r ? { count: r.count, median_bz: r.median_bz, n_bz: r.n_bz, median_speed: r.median_speed, n_speed: r.n_speed } : empty;
  };
  const seen = pick(true);
  const notSeen = pick(false);
  const total = seen.count + notSeen.count;
  res.json({ total, seen_share: total ? seen.count / total : null, seen, not_seen: notSeen });
});

sightingsRouter.get('/:id', async (req, res) => {
  const { rows } = await query('SELECT * FROM sightings WHERE id = $1', [id(req.params.id)]);
  if (!rows.length) throw notFound();
  res.json(rows[0]);
});

sightingsRouter.post('/', async (req, res) => {
  const b = req.body ?? {};
  const obs = observedAt(b.observed_at);
  const seen = bool(b.seen, 'Näkyikö');
  const inten = intensity(b.intensity);
  if (!seen && inten !== null) throw bad('Voimakkuus annetaan vain, kun revontulet näkyivät');
  const loc = await locationFor(optionalId(b.location_id, 'Sijainti'));
  const settings = await getSettings();
  const [snapshot, cloud] = await Promise.all([
    spaceSnapshot(obs.getTime(), settings),
    cloudSnapshot(obs.getTime(), loc.lat, loc.lon),
  ]);
  const { rows } = await query(
    `INSERT INTO sightings (observed_at, location_id, location_name, lat, lon, seen, intensity, sky, notes,
       space_snapshot, cloud_forecast_pct)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [obs, loc.id, loc.name, loc.lat, loc.lon, seen, inten, sky(b.sky), note(b.notes),
      snapshot === null ? null : JSON.stringify(snapshot), cloud]
  );
  res.status(201).json(rows[0]);
});

sightingsRouter.put('/:id', async (req, res) => {
  const sid = id(req.params.id);
  const b = req.body ?? {};
  const { rows: cur } = await query('SELECT * FROM sightings WHERE id = $1', [sid]);
  if (!cur.length) throw notFound();
  const row = { ...cur[0] };
  if (has(b, 'observed_at')) row.observed_at = observedAt(b.observed_at);
  if (has(b, 'seen')) row.seen = bool(b.seen, 'Näkyikö');
  if (has(b, 'intensity')) row.intensity = intensity(b.intensity);
  if (!row.seen) {
    if (has(b, 'intensity') && row.intensity !== null) throw bad('Voimakkuus annetaan vain, kun revontulet näkyivät');
    row.intensity = null;
  }
  if (has(b, 'sky')) row.sky = sky(b.sky);
  if (has(b, 'notes')) row.notes = note(b.notes);
  if (has(b, 'location_id')) {
    const locId = optionalId(b.location_id, 'Sijainti');
    if (locId !== null && locId !== row.location_id) {
      const loc = await locationFor(locId);
      Object.assign(row, { location_id: loc.id, location_name: loc.name, lat: loc.lat, lon: loc.lon });
    }
  }
  const { rows } = await query(
    `UPDATE sightings SET observed_at = $1, location_id = $2, location_name = $3, lat = $4, lon = $5,
       seen = $6, intensity = $7, sky = $8, notes = $9, updated_at = now()
     WHERE id = $10 RETURNING *`,
    [row.observed_at, row.location_id, row.location_name, row.lat, row.lon, row.seen, row.intensity,
      row.sky, row.notes, sid]
  );
  res.json(rows[0]);
});

sightingsRouter.delete('/:id', async (req, res) => {
  const { rowCount } = await query('DELETE FROM sightings WHERE id = $1', [id(req.params.id)]);
  if (!rowCount) throw notFound();
  res.status(204).end();
});
