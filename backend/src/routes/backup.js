// Vienti (JSON-varmuuskopio, päiväkirja CSV:nä) ja JSON-varmuuskopion palautus.
// Palautus validoi koko tiedoston ennen muutoksia ja ajetaan yhtenä transaktiona.
import { Router } from 'express';
import { query, tx } from '../db.js';
import { getSettings, SETTINGS_FIELDS } from '../data.js';
import { validateSettings, checkDx } from './settings.js';
import { SKY_VALUES } from './sightings.js';
import { HttpError, text, note, number, timestamp } from '../validate.js';

export const backupRouter = Router();

export const FORMAT_VERSION = 1;
const SNAPSHOT_FIELDS = [
  'speed_kms', 'bz_nt', 'proton_flux_10mev_pfu', 'proton_flux_100mev_pfu',
  'delta_x_nt', 'dxdt_nt_per_min', 'kp', 'source_time',
];

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date());
const iso = d => (d === null || d === undefined ? null : new Date(d).toISOString());

backupRouter.get('/json', async (_req, res) => {
  const [locations, settings, sightings] = await Promise.all([
    query('SELECT * FROM locations ORDER BY id').then(r => r.rows),
    getSettings(),
    query('SELECT * FROM sightings ORDER BY observed_at, id').then(r => r.rows),
  ]);
  const { id: _id, ...settingsOut } = settings;
  res.setHeader('Content-Disposition', `attachment; filename="revontulet-varmuuskopio-${today()}.json"`);
  res.json({ format_version: FORMAT_VERSION, exported_at: new Date().toISOString(), locations, settings: settingsOut, sightings });
});

// CSV: suomalainen Excel (puolipiste, desimaalipilkku, UTF-8 BOM), ajat Suomen aikaa
const helsinki = new Intl.DateTimeFormat('fi-FI', {
  timeZone: 'Europe/Helsinki', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
});
function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v).replace('.', ',');
  const s = String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

backupRouter.get('/csv', async (_req, res) => {
  const { rows } = await query('SELECT * FROM sightings ORDER BY observed_at, id');
  const head = ['havaintoaika', 'sijainti', 'lat', 'lon', 'näkyi', 'voimakkuus', 'taivas', 'muistiinpanot',
    'pilvisyysennuste_pct', ...SNAPSHOT_FIELDS];
  const lines = [head.join(';')];
  for (const r of rows) {
    const snap = r.space_snapshot ?? {};
    const sourceTime = snap.source_time ? helsinki.format(new Date(snap.source_time)) : null;
    lines.push([
      helsinki.format(r.observed_at), r.location_name, r.lat, r.lon, r.seen ? 'kyllä' : 'ei', r.intensity,
      r.sky, r.notes, r.cloud_forecast_pct,
      ...SNAPSHOT_FIELDS.map(k => (k === 'source_time' ? sourceTime : snap[k] ?? null)),
    ].map(csvCell).join(';'));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="revontulet-paivakirja-${today()}.csv"`);
  res.send(`﻿${lines.join('\r\n')}\r\n`);
});

// --- Palautus ---

// Virheilmoitus kertoo, missä kohdassa tiedostoa vika on
function at(where, fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof HttpError) throw new HttpError(400, `${where}: ${e.message}`);
    throw e;
  }
}
const fail = msg => { throw new HttpError(400, msg); };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const optTime = (v, f) => (v === undefined || v === null ? null : timestamp(v, f));

export function validateBackup(b) {
  if (!isObj(b)) fail('Tiedosto ei ole revontulisovelluksen varmuuskopio');
  if (b.format_version !== FORMAT_VERSION) fail(`Tuntematon varmuuskopion versio (${b.format_version ?? 'puuttuu'})`);
  if (!Array.isArray(b.locations) || !Array.isArray(b.sightings) || !isObj(b.settings)) {
    fail('Varmuuskopiosta puuttuu locations, settings tai sightings');
  }
  if (!b.locations.length) fail('Varmuuskopiossa ei ole yhtään sijaintia');

  const ids = new Set();
  const locations = b.locations.map((l, i) => at(`Sijainti ${i + 1}`, () => {
    if (!isObj(l)) fail('virheellinen rivi');
    const oldId = number(l.id, 'id', { min: 1, max: 2147483647, int: true });
    if (ids.has(oldId)) fail(`id ${oldId} toistuu`);
    ids.add(oldId);
    if (typeof l.is_active !== 'boolean') fail('is_active: virheellinen arvo');
    return {
      oldId,
      name: text(l.name, 'Nimi', { required: true, maxLen: 60 }),
      lat: number(l.lat, 'Leveysaste', { min: -90, max: 90 }),
      lon: number(l.lon, 'Pituusaste', { min: -180, max: 180 }),
      is_active: l.is_active,
      created_at: optTime(l.created_at, 'created_at'),
    };
  }));
  const active = locations.filter(l => l.is_active).length;
  if (active !== 1) fail(`Varmuuskopiossa pitää olla täsmälleen yksi aktiivinen sijainti (nyt ${active})`);

  const settings = at('Asetukset', () => {
    const { id: _id, updated_at: _u, ...rest } = b.settings;
    const s = validateSettings(rest, { partial: false });
    checkDx(s);
    return s;
  });

  const sightings = b.sightings.map((s, i) => at(`Havainto ${i + 1}`, () => {
    if (!isObj(s)) fail('virheellinen rivi');
    if (typeof s.seen !== 'boolean') fail('seen: virheellinen arvo');
    const intensity = number(s.intensity, 'Voimakkuus', { min: 1, max: 5, int: true, optional: true });
    if (!s.seen && intensity !== null) fail('Voimakkuus annettu, vaikka revontulet eivät näkyneet');
    if (s.sky !== null && s.sky !== undefined && !SKY_VALUES.includes(s.sky)) fail('Taivas: virheellinen arvo');
    const locationId = s.location_id === null || s.location_id === undefined ? null
      : number(s.location_id, 'location_id', { min: 1, int: true });
    if (locationId !== null && !ids.has(locationId)) fail(`location_id ${locationId} ei löydy varmuuskopion sijainneista`);
    let snapshot = null;
    if (s.space_snapshot !== null && s.space_snapshot !== undefined) {
      if (!isObj(s.space_snapshot)) fail('space_snapshot: virheellinen arvo');
      snapshot = {};
      for (const k of SNAPSHOT_FIELDS) {
        const v = s.space_snapshot[k];
        if (k === 'source_time') snapshot[k] = v === null || v === undefined ? null : iso(timestamp(v, k));
        else snapshot[k] = number(v, k, { optional: true });
      }
    }
    return {
      observed_at: timestamp(s.observed_at, 'observed_at'),
      locationId,
      location_name: text(s.location_name, 'Sijainnin nimi', { required: true, maxLen: 60 }),
      lat: number(s.lat, 'Leveysaste', { min: -90, max: 90 }),
      lon: number(s.lon, 'Pituusaste', { min: -180, max: 180 }),
      seen: s.seen,
      intensity,
      sky: s.sky ?? null,
      notes: note(s.notes),
      space_snapshot: snapshot,
      cloud_forecast_pct: number(s.cloud_forecast_pct, 'cloud_forecast_pct', { min: 0, max: 100, optional: true }),
      created_at: optTime(s.created_at, 'created_at'),
      updated_at: optTime(s.updated_at, 'updated_at'),
    };
  }));

  return { locations, settings, sightings };
}

backupRouter.post('/restore', async (req, res) => {
  const data = validateBackup(req.body);
  await tx(async c => {
    await c.query('TRUNCATE sightings, locations RESTART IDENTITY');
    const idMap = new Map();
    for (const l of data.locations) {
      const { rows } = await c.query(
        `INSERT INTO locations (name, lat, lon, is_active, created_at) VALUES ($1, $2, $3, $4, COALESCE($5, now()))
         RETURNING id`,
        [l.name, l.lat, l.lon, l.is_active, l.created_at]
      );
      idMap.set(l.oldId, rows[0].id);
    }
    const keys = Object.keys(SETTINGS_FIELDS);
    await c.query(
      `UPDATE settings SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_at = now() WHERE id = 1`,
      keys.map(k => data.settings[k])
    );
    for (const s of data.sightings) {
      await c.query(
        `INSERT INTO sightings (observed_at, location_id, location_name, lat, lon, seen, intensity, sky, notes,
           space_snapshot, cloud_forecast_pct, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, COALESCE($12, now()), COALESCE($13, now()))`,
        [s.observed_at, s.locationId === null ? null : idMap.get(s.locationId), s.location_name, s.lat, s.lon,
          s.seen, s.intensity, s.sky, s.notes, s.space_snapshot === null ? null : JSON.stringify(s.space_snapshot),
          s.cloud_forecast_pct, s.created_at, s.updated_at]
      );
    }
  });
  res.json({ locations: data.locations.length, sightings: data.sightings.length });
});


