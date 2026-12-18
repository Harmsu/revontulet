// NOAA SWPC -syötteet (ei API-avainta). Jäsentimet sietävät sekä numero- että
// merkkijonoarvot ja sekä taulukon että yksittäisen olion (SWPC:n formaattimuutos 3/2026).
import { fetchJson } from './http.js';
import { cached } from './cache.js';

const BASE = 'https://services.swpc.noaa.gov';
export const URLS = {
  speed: `${BASE}/products/summary/solar-wind-speed.json`,
  magField: `${BASE}/products/summary/solar-wind-mag-field.json`,
  // Bz:n ja nopeuden minuuttisarjat "sustained"-sääntöä varten. Speksin
  // products/solar-wind/*-1-day.json palauttaa 404 (tarkistettu 15.12.2026).
  rtswMag: `${BASE}/json/rtsw/rtsw_mag_1m.json`,
  rtswWind: `${BASE}/json/rtsw/rtsw_wind_1m.json`,
  magnetometers: `${BASE}/json/goes/primary/magnetometers-1-day.json`,
  protons: `${BASE}/json/goes/primary/integral-protons-1-day.json`,
  kp1m: `${BASE}/json/planetary_k_index_1m.json`,
  kp3h: `${BASE}/products/noaa-planetary-k-index.json`,
  ovation: `${BASE}/json/ovation_aurora_latest.json`,
};

const NOAA_TTL = 25 * 1000;
const KP_TTL = 5 * 60 * 1000;
const OVATION_TTL = 5 * 60 * 1000;

// NOAA:n aikaleimoissa ei aina ole aikavyöhykettä: ne ovat UTC:tä
export function parseTime(s) {
  if (typeof s !== 'string') return null;
  const t = Date.parse(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(t) ? null : t;
}

export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

const asList = d => (Array.isArray(d) ? d : d && typeof d === 'object' ? [d] : []);
const byTime = (a, b) => a.t - b.t;

// Yhteenvetosyötteet: viimeinen alkio
export function parseSummary(data, field, fallbackField) {
  const last = asList(data).at(-1);
  if (!last) return { value: null, t: null };
  const v = num(last[field]) ?? (fallbackField ? num(last[fallbackField]) : null);
  return { value: v, t: parseTime(last.time_tag) };
}

// RTSW: useita L1-satelliitteja, NOAA:n käyttämä lähde on merkitty active: true
export function parseRtsw(data, field) {
  return asList(data)
    .filter(r => r.active === true || r.active === 'true')
    .map(r => ({ t: parseTime(r.time_tag), value: num(r[field]), source: r.source ?? null }))
    .filter(r => r.t !== null)
    .sort(byTime);
}

export function parseMagnetometer(data) {
  return asList(data)
    .map(r => ({
      t: parseTime(r.time_tag), satellite: r.satellite ?? null,
      hp: num(r.Hp), he: num(r.He), hn: num(r.Hn),
    }))
    .filter(r => r.t !== null)
    .sort(byTime);
}

export function parseProtons(data) {
  const rows = new Map(); // t -> { t, e10, e100 }
  for (const r of asList(data)) {
    const t = parseTime(r.time_tag);
    if (t === null) continue;
    const key = r.energy === '>=10 MeV' ? 'e10' : r.energy === '>=100 MeV' ? 'e100' : null;
    if (!key) continue;
    const row = rows.get(t) ?? { t, e10: null, e100: null };
    row[key] = num(r.flux);
    rows.set(t, row);
  }
  return [...rows.values()].sort(byTime);
}

// Kp 1 min: kp ("5M" = 5−, "5Z" = 5, "5P" = 5+), estimated_kp, kp_index
export function parseKp1m(data) {
  return asList(data)
    .map(r => ({ t: parseTime(r.time_tag), value: num(r.estimated_kp) ?? num(r.kp_index), code: r.kp ?? null }))
    .filter(r => r.t !== null && r.value !== null)
    .sort(byTime);
}

// Kp 3 h (varasyöte ja havaintojen snapshot): olioiden lista, kenttä Kp.
// Vanha muoto (taulukko, jonka ensimmäinen rivi on otsikko) hyväksytään myös.
export function parseKp3h(data) {
  const list = asList(data);
  let rows;
  if (Array.isArray(list[0])) {
    const [head, ...rest] = list;
    const ti = head.indexOf('time_tag');
    const ki = head.indexOf('Kp');
    rows = rest.map(r => ({ time_tag: r[ti], Kp: r[ki] }));
  } else {
    rows = list;
  }
  return rows
    .map(r => ({ t: parseTime(r.time_tag), value: num(r.Kp ?? r.kp), code: null }))
    .filter(r => r.t !== null && r.value !== null)
    .sort(byTime);
}

export function parseOvation(data) {
  if (!data || !Array.isArray(data.coordinates)) throw new Error('OVATION: tuntematon rakenne');
  return {
    observation_time: parseTime(data['Observation Time']),
    forecast_time: parseTime(data['Forecast Time']),
    // [pituus 0–359, leveys, arvo]
    coordinates: data.coordinates,
  };
}

const load = (key, ttl, url, parse) => cached(key, ttl, async () => parse(await fetchJson(url)));

export const getSpeed = () => load('speed', NOAA_TTL, URLS.speed, d => parseSummary(d, 'proton_speed'));
export const getBz = () => load('bz', NOAA_TTL, URLS.magField, d => parseSummary(d, 'bz_gsm', 'Bz'));
export const getRtswMag = () => load('rtswMag', NOAA_TTL, URLS.rtswMag, d => parseRtsw(d, 'bz_gsm'));
export const getRtswWind = () => load('rtswWind', NOAA_TTL, URLS.rtswWind, d => parseRtsw(d, 'proton_speed'));
export const getMagnetometer = () => load('magnetometer', NOAA_TTL, URLS.magnetometers, parseMagnetometer);
export const getProtons = () => load('protons', NOAA_TTL, URLS.protons, parseProtons);
export const getKp3h = () => load('kp3h', KP_TTL, URLS.kp3h, parseKp3h);
export const getOvation = () => load('ovation', OVATION_TTL, URLS.ovation, parseOvation);

// Ensisijaisesti 1 min -syöte, varalla 3 h -syöte
export async function getKp() {
  try {
    const r = await load('kp1m', KP_TTL, URLS.kp1m, parseKp1m);
    if (r.data.length) return { ...r, source: '1m' };
  } catch { /* varasyötteeseen */ }
  const r = await getKp3h();
  return { ...r, source: '3h' };
}
