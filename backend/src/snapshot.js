// Havainnon avaruussään snapshot: lähin datapiste NOAA:n vuorokauden syötteistä, kun
// havainto on viimeisen 24 tunnin sisällä. Pilvisyysennuste, kun havainto on alle 3 h sitten.
import * as noaa from './sources/noaa.js';
import { getCloud, cloudAt, floorHour } from './sources/fmi.js';
import { magnetic } from './space.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const TOLERANCE = 10 * MIN;

const data = async p => {
  try {
    return (await p).data;
  } catch {
    return null;
  }
};

export function nearest(rows, t, pick = r => r.value, tol = TOLERANCE) {
  let best = null;
  for (const r of rows ?? []) {
    if (pick(r) === null || pick(r) === undefined) continue;
    if (!best || Math.abs(r.t - t) < Math.abs(best.t - t)) best = r;
  }
  return best && Math.abs(best.t - t) <= tol ? best : null;
}

export async function spaceSnapshot(observedMs, settings, now = Date.now()) {
  if (observedMs > now + TOLERANCE || now - observedMs > 24 * HOUR) return null;
  const [wind, mag, gmag, prot, kp1m, kp3h] = await Promise.all([
    data(noaa.getRtswWind()), data(noaa.getRtswMag()), data(noaa.getMagnetometer()),
    data(noaa.getProtons()), data(noaa.getKp()), data(noaa.getKp3h()),
  ]);
  const w = nearest(wind, observedMs);
  const b = nearest(mag, observedMs);
  const p = nearest(prot, observedMs, r => r.e10 ?? r.e100);
  // Magneettinen poikkeama sen hetken tilanteesta (data havaintohetkeen asti)
  const m = gmag ? magnetic(gmag.filter(r => r.t <= observedMs + MIN), { baselineHours: settings.baseline_hours }) : null;
  const mOk = m && Math.abs(m.t - observedMs) <= TOLERANCE;
  // Kp: minuuttisyöte, muuten viimeisin 3 h -arvo havaintohetkellä
  let kp = nearest(kp1m, observedMs)?.value ?? null;
  if (kp === null && kp3h) {
    const prev = kp3h.filter(r => r.t <= observedMs && observedMs - r.t < 3 * HOUR).at(-1);
    kp = prev?.value ?? null;
  }
  const sourceT = w?.t ?? b?.t ?? null;
  return {
    speed_kms: w?.value ?? null,
    bz_nt: b?.value ?? null,
    proton_flux_10mev_pfu: p?.e10 ?? null,
    proton_flux_100mev_pfu: p?.e100 ?? null,
    delta_x_nt: mOk ? m.delta_x : null,
    dxdt_nt_per_min: mOk ? m.dxdt : null,
    kp,
    source_time: sourceT === null ? null : new Date(sourceT).toISOString(),
  };
}

export async function cloudSnapshot(observedMs, lat, lon, now = Date.now()) {
  if (observedMs > now + TOLERANCE || now - observedMs >= 3 * HOUR) return null;
  try {
    const r = await getCloud(lat, lon, { startMs: floorHour(observedMs), hours: 1 });
    return cloudAt(r.data, observedMs)?.pct ?? null;
  } catch {
    return null;
  }
}
