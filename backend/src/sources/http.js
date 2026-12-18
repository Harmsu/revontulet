// Ulkoiset haut (NOAA, FMI). Testeissä ja paikallisessa kehityksessä ilman verkkoa
// SOURCE_FIXTURE_DIR ohjaa haut tallennettuihin vastauksiin: tiedosto valitaan URL:n
// viimeisestä osasta, ja aikaleimat siirretään niin, että data näyttää tuoreelta.
import fs from 'node:fs';
import path from 'node:path';

const TIMEOUT_MS = 15000;

// Fixtuurien hetki: vastaukset tallennettiin 2026-12-15 noin klo 09.10 UTC
const FIXTURE_REF = Date.parse('2026-12-15T09:10:00Z');

// Testit voivat korvata yksittäisen fixtuurin: nimi -> merkkijono tai Error
export const fixtureOverrides = new Map();

function fixtureName(url) {
  const u = new URL(url);
  if (u.hostname === 'opendata.fmi.fi') return 'fmi-cloud.xml';
  return path.posix.basename(u.pathname);
}

const ISO_RE = /(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?(Z?)/g;

function shiftTimes(text) {
  const shift = Math.floor((Date.now() - FIXTURE_REF) / 60000) * 60000;
  return text.replace(ISO_RE, (_m, base, _frac, z) => {
    const d = new Date(Date.parse(`${base}Z`) + shift).toISOString().slice(0, 19);
    return d + z;
  });
}

async function fetchText(url) {
  const dir = process.env.SOURCE_FIXTURE_DIR;
  if (dir) {
    const name = fixtureName(url);
    if (fixtureOverrides.has(name)) {
      const o = fixtureOverrides.get(name);
      if (o instanceof Error) throw o;
      return o;
    }
    return shiftTimes(fs.readFileSync(path.join(dir, name), 'utf8'));
  }
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'harmsun-revontulet (hobby app)' },
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname}: HTTP ${res.status}`);
  return res.text();
}

export async function fetchJson(url) {
  const text = await fetchText(url);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${new URL(url).hostname}: virheellinen JSON`);
  }
}

export { fetchText };
