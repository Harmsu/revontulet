// Avaruussään laskenta (puhtaat funktiot): magneettinen poikkeama, aurinkotuulen tila,
// plasman saapumisarvio, Kp-luokka, pimeys ja katsomisarvio. Ei ennusteita: vain mittauksia
// ja käyttäjän kynnysarvoja.
import { getPosition } from 'suncalc';

const MIN = 60 * 1000;
export const STALE_AFTER_MS = 10 * MIN;
export const L1_DISTANCE_KM = 1500000;

export function median(values) {
  const v = values.filter(x => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

const round = (x, d = 1) => (x === null || x === undefined ? null : Math.round(x * 10 ** d) / 10 ** d);

// Magneettinen poikkeama GOES-magnetometristä.
// baseline = Hp:n mediaani viimeisen baselineHours tunnin ajalta (vain samalta satelliitilta,
// koska primary-satelliitti voi vaihtua kesken vuorokauden). delta_X = Hp - baseline,
// dX/dt = Hp - edellisen minuutin Hp.
export function magnetic(rows, { baselineHours, seriesMinutes = 120 }) {
  const valid = rows.filter(r => r.hp !== null);
  const latest = valid.at(-1);
  if (!latest) return null;
  const same = valid.filter(r => r.satellite === latest.satellite);
  const baseline = median(same.filter(r => r.t > latest.t - baselineHours * 60 * MIN).map(r => r.hp));
  const withDx = same.map((r, i) => {
    const prev = same[i - 1];
    const dxdt = prev && Math.abs(r.t - prev.t - MIN) < 5000 ? r.hp - prev.hp : null;
    return { ...r, delta_x: r.hp - baseline, dxdt };
  });
  const last = withDx.at(-1);
  return {
    satellite: latest.satellite,
    t: latest.t,
    baseline: round(baseline),
    hp: round(last.hp),
    delta_x: round(last.delta_x),
    dxdt: round(last.dxdt),
    series: withDx.filter(r => r.t > latest.t - seriesMinutes * MIN).map(r => ({
      t: r.t, hp: round(r.hp), he: round(r.he), hn: round(r.hn), delta_x: round(r.delta_x), dxdt: round(r.dxdt),
    })),
  };
}

// Bz <= kynnys jokaisella minuutilla viimeisen `minutes` minuutin ajan (ikkuna päättyy
// viimeisimpään mittaukseen). Vähintään 80 % minuuteista pitää olla dataa.
export function sustainedBz(rows, { threshold, minutes }) {
  const valid = rows.filter(r => r.value !== null);
  const latest = valid.at(-1);
  if (!latest) return { sustained: false, coverage: 0, available: false };
  const win = valid.filter(r => r.t > latest.t - minutes * MIN);
  const coverage = Math.min(1, win.length / minutes);
  return {
    sustained: coverage >= 0.8 && win.every(r => r.value <= threshold),
    coverage: round(coverage, 2),
    available: true,
  };
}

export function arrivalMinutes(speedKms) {
  if (!speedKms || speedKms <= 0) return null;
  return Math.round(L1_DISTANCE_KM / speedKms / 60);
}

// Kp desimaalina -> NOAA-merkintä kolmasosin: 4.67 -> "5-", 5 -> "5", 5.33 -> "5+"
export function kpLabel(value, code = null) {
  if (typeof code === 'string' && /^\d[MZP]$/.test(code)) {
    return code[0] + { M: '-', Z: '', P: '+' }[code[1]];
  }
  if (value === null || value === undefined) return null;
  const thirds = Math.round(value * 3);
  const base = Math.round(thirds / 3);
  const diff = thirds - base * 3;
  return `${base}${diff < 0 ? '-' : diff > 0 ? '+' : ''}`;
}

// NOAA:n G-asteikko: Kp 5 -> G1, 6 -> G2, 7 -> G3, 8 ja 9- -> G4, 9 -> G5
export function gScale(label) {
  if (!label) return null;
  const n = Number(label[0]);
  if (n < 5) return null;
  if (n === 9) return label === '9-' ? 'G4' : 'G5';
  return `G${n - 4}`;
}

// Aurinkotuulen tila (speksin taulukko)
export function solarWindState({ speed, bz, sustained }, s) {
  const speedOk = speed !== null && speed >= s.speed_threshold;
  const fastSouth = speedOk && bz !== null && bz < 0;
  let state = 'rauhallinen';
  if (sustained && speedOk) state = 'aktiivinen';
  else if (sustained || fastSouth) state = 'valmiustila';
  return { state, speed_ok: speedOk, bz_sustained: !!sustained };
}

// Auringon korkeus ja pimeys. Jos nyt ei ole pimeää, etsitään seuraavan 24 h ajalta
// hetki, jolloin pimeä alkaa (10 min välein). Jos sitä ei löydy, pimeää ei tule (kesä).
export function darkness(lat, lon, maxElevation, now = Date.now()) {
  // suncalc 2: altitude asteina, ilmakehän taittuminen huomioituna
  const elev = t => getPosition(new Date(t), lat, lon).altitude;
  const e = elev(now);
  const dark = e <= maxElevation;
  let darkFrom = null;
  if (!dark) {
    for (let t = now + 10 * MIN; t <= now + 24 * 60 * MIN; t += 10 * MIN) {
      if (elev(t) <= maxElevation) { darkFrom = t; break; }
    }
  }
  return { sun_elevation: round(e), dark, dark_from: darkFrom, no_darkness: !dark && darkFrom === null };
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const sentence = parts => (parts.length ? `${cap(parts.join(', '))}.` : '');
// Suomalainen muoto: desimaalipilkku ja oikea miinusmerkki
const fmt = n => String(Math.round(n)).replace('-', '−');
const fmt1 = n => String(round(n)).replace('.', ',').replace('-', '−');

// Katsomisarvio. Palauttaa { state: 'katso' | 'valmius' | 'rauhallinen', title, reason }.
// Syy näytetään aina. Tekstissä ei puhuta ennusteesta.
export function assess({ sw, speed, bz, deltaX, dark, cloudPct }, s) {
  const dxTrigger = deltaX !== null && deltaX <= s.dx_warn;
  const swGo = sw.state === 'aktiivinen';
  const trigger = swGo || dxTrigger;
  const cloudOk = cloudPct !== null && cloudPct <= s.cloud_max_pct;

  const positives = [];
  if (sw.bz_sustained) positives.push(`Bz on ollut etelässä vähintään ${s.sustained_minutes} min`);
  if (sw.speed_ok) positives.push(`aurinkotuuli on nopea (${fmt(speed)} km/s)`);
  if (dxTrigger) positives.push(`magneettikentässä ${deltaX <= s.dx_alert ? 'voimakas lahti' : 'lahti'} (ΔX ${fmt(deltaX)} nT)`);

  const missing = [];
  if (!sw.bz_sustained) {
    if (bz === null) missing.push('Bz-tieto puuttuu');
    else if (bz >= 0) missing.push('Bz ei ole kääntynyt etelään');
    else if (bz > s.bz_threshold) missing.push(`Bz ei ole kääntynyt riittävästi (${fmt1(bz)} nT)`);
    else missing.push('Bz ei ole ollut etelässä riittävän pitkään');
  }
  if (!sw.speed_ok) missing.push(speed === null ? 'nopeustieto puuttuu' : `aurinkotuuli on hidas (${fmt(speed)} km/s)`);

  const blockers = [];
  if (!dark) blockers.push('ei pimeää');
  if (cloudPct === null) blockers.push('pilvisyystieto puuttuu');
  else if (!cloudOk) blockers.push(`pilvistä (${fmt(cloudPct)} %)`);

  if (trigger && dark && cloudOk) {
    return {
      state: 'katso', title: 'Nyt kannattaa katsoa ulos',
      reason: sentence([...positives, 'pimeää', `pilvisyys ${fmt(cloudPct)} %`]),
    };
  }
  if (trigger || sw.state === 'valmiustila') {
    // Aurinkotuuli tai magneettikenttä reagoi, mutta jokin estää
    const why = trigger ? blockers : [...missing, ...blockers];
    return { state: 'valmius', title: 'Valmiustila', reason: sentence([...why, ...(trigger ? [] : positives)]) };
  }
  return { state: 'rauhallinen', title: 'Rauhallista', reason: sentence([...missing, ...blockers]) };
}

// OVATION-soikio valitun sijainnin ympäristöön. Pituusaste 0–359 -> -180…180.
// Palauttaa [[lat, lon, arvo]].
export function ovationAround(coords, lat, lon, { latRange = 12, lonRange = 25, minValue = 5 } = {}) {
  const out = [];
  for (const [rawLon, pLat, v] of coords) {
    if (v < minValue || Math.abs(pLat - lat) > latRange) continue;
    // Pituusaste lähimmäksi sijaintia (myös 180. pituuspiirin yli), jotta ruudut ovat yhtenäiset
    let pLon = rawLon > 180 ? rawLon - 360 : rawLon;
    if (pLon - lon > 180) pLon -= 360;
    else if (pLon - lon < -180) pLon += 360;
    if (Math.abs(pLon - lon) > lonRange) continue;
    out.push([pLat, pLon, v]);
  }
  return out;
}
