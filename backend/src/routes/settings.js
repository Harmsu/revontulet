// Kynnysarvot ja Geiger-asetukset (yksi rivi)
import { Router } from 'express';
import { query } from '../db.js';
import { SETTINGS_FIELDS, getSettings } from '../data.js';
import { number, bool, has, bad } from '../validate.js';

export const settingsRouter = Router();

// Tarkistaa annetut kentät; palauttaa { kenttä: arvo }. Tuntemattomat kentät hylätään.
export function validateSettings(body, { partial }) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Virheelliset asetukset');
  const out = {};
  for (const key of Object.keys(body)) {
    if (!has(SETTINGS_FIELDS, key) && !['id', 'updated_at'].includes(key)) throw bad(`Tuntematon asetus: ${key}`);
  }
  for (const [key, rule] of Object.entries(SETTINGS_FIELDS)) {
    if (!has(body, key)) {
      if (partial) continue;
      if (rule.default !== undefined) { out[key] = rule.default; continue; }
      throw bad(`${rule.label} puuttuu`);
    }
    out[key] = rule.bool ? bool(body[key], rule.label) : number(body[key], rule.label, rule);
  }
  return out;
}

export function checkDx(s) {
  if (s.dx_alert > s.dx_warn) throw bad('Voimakkaan lahden kynnyksen pitää olla pienempi tai yhtä suuri kuin lahden kynnyksen');
}

settingsRouter.get('/', async (_req, res) => {
  res.json(await getSettings());
});

settingsRouter.put('/', async (req, res) => {
  const changes = validateSettings(req.body, { partial: true });
  const current = await getSettings();
  checkDx({ ...current, ...changes });
  const keys = Object.keys(changes);
  if (!keys.length) return res.json(current);
  const sets = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
  const { rows } = await query(
    `UPDATE settings SET ${sets}, updated_at = now() WHERE id = 1 RETURNING *`,
    keys.map(k => changes[k])
  );
  res.json(rows[0]);
});

settingsRouter.post('/reset', async (_req, res) => {
  const sets = Object.keys(SETTINGS_FIELDS).map(k => `${k} = DEFAULT`).join(', ');
  const { rows } = await query(`UPDATE settings SET ${sets}, updated_at = now() WHERE id = 1 RETURNING *`);
  res.json(rows[0]);
});
