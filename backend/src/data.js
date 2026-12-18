// Yhteiset tietokantahaut: asetukset ja aktiivinen sijainti
import { query } from './db.js';

// Asetusten kentät, sallitut välit ja tyypit (validointi, palautus ja käyttöliittymä).
// bool-kentän default koskee vanhaa varmuuskopiota, josta kenttä puuttuu.
export const SETTINGS_FIELDS = {
  bz_threshold: { min: -50, max: 0, label: 'Bz-kynnys (nT)' },
  speed_threshold: { min: 200, max: 1500, int: true, label: 'Nopeuskynnys (km/s)' },
  sustained_minutes: { min: 1, max: 120, int: true, label: 'Bz-kesto (min)' },
  baseline_hours: { min: 1, max: 23, int: true, label: 'Perustason ikkuna (h)' },
  dx_warn: { min: -2000, max: 0, label: 'ΔX-lahti (nT)' },
  dx_alert: { min: -2000, max: 0, label: 'ΔX voimakas lahti (nT)' },
  cloud_max_pct: { min: 0, max: 100, int: true, label: 'Pilvisyys enintään (%)' },
  sun_max_elevation: { min: -18, max: 0, label: 'Aurinko enintään (°)' },
  aperture_g: { min: 0.01, max: 999.99, label: 'Aukko G' },
  click_rate_cap_hz: { min: 1, max: 200, int: true, label: 'Klikkitaajuuden yläraja (Hz)' },
  santa_card_enabled: { bool: true, default: true, label: 'Joulupukki-välilehti' },
};

export async function getSettings(db = { query }) {
  const { rows } = await db.query('SELECT * FROM settings WHERE id = 1');
  return rows[0];
}

export async function getActiveLocation(db = { query }) {
  const { rows } = await db.query('SELECT * FROM locations WHERE is_active');
  return rows[0] ?? null;
}
