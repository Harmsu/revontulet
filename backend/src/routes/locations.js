// Sijainnit: täsmälleen yksi aktiivinen. Aktiivista tai viimeistä sijaintia ei voi poistaa.
import { Router } from 'express';
import { query, tx } from '../db.js';
import { id, text, number, has, notFound, conflict } from '../validate.js';

export const locationsRouter = Router();

function fields(body, partial) {
  const out = {};
  if (!partial || has(body, 'name')) out.name = text(body.name, 'Nimi', { required: true, maxLen: 60 });
  if (!partial || has(body, 'lat')) out.lat = number(body.lat, 'Leveysaste', { min: -90, max: 90 });
  if (!partial || has(body, 'lon')) out.lon = number(body.lon, 'Pituusaste', { min: -180, max: 180 });
  return out;
}

locationsRouter.get('/', async (_req, res) => {
  const { rows } = await query('SELECT * FROM locations ORDER BY is_active DESC, name, id');
  res.json(rows);
});

locationsRouter.post('/', async (req, res) => {
  const f = fields(req.body ?? {}, false);
  const { rows } = await query(
    'INSERT INTO locations (name, lat, lon) VALUES ($1, $2, $3) RETURNING *',
    [f.name, f.lat, f.lon]
  );
  res.status(201).json(rows[0]);
});

locationsRouter.put('/:id', async (req, res) => {
  const f = fields(req.body ?? {}, true);
  const { rows } = await query(
    `UPDATE locations SET name = COALESCE($1, name), lat = COALESCE($2, lat), lon = COALESCE($3, lon)
     WHERE id = $4 RETURNING *`,
    [f.name ?? null, f.lat ?? null, f.lon ?? null, id(req.params.id)]
  );
  if (!rows.length) throw notFound();
  res.json(rows[0]);
});

locationsRouter.post('/:id/activate', async (req, res) => {
  const locId = id(req.params.id);
  const row = await tx(async c => {
    const { rows } = await c.query('SELECT id FROM locations WHERE id = $1 FOR UPDATE', [locId]);
    if (!rows.length) throw notFound();
    await c.query('UPDATE locations SET is_active = false WHERE is_active AND id <> $1', [locId]);
    return (await c.query('UPDATE locations SET is_active = true WHERE id = $1 RETURNING *', [locId])).rows[0];
  });
  res.json(row);
});

locationsRouter.delete('/:id', async (req, res) => {
  const locId = id(req.params.id);
  await tx(async c => {
    const { rows } = await c.query('SELECT is_active FROM locations WHERE id = $1 FOR UPDATE', [locId]);
    if (!rows.length) throw notFound();
    if (rows[0].is_active) throw conflict('Aktiivista sijaintia ei voi poistaa. Vaihda ensin toinen sijainti aktiiviseksi.');
    // Havainnot säilyttävät sijainnin nimen ja koordinaatit (location_id -> NULL)
    await c.query('DELETE FROM locations WHERE id = $1', [locId]);
  });
  res.status(204).end();
});
