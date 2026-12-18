// Reaaliaikadata: /api/now (koottu tilanne), /api/cloud (pilvisyys), /api/aurora-oval (OVATION)
import { Router } from 'express';
import * as noaa from '../sources/noaa.js';
import { getCloud, cloudAt } from '../sources/fmi.js';
import { getSettings, getActiveLocation } from '../data.js';
import {
  magnetic, sustainedBz, arrivalMinutes, kpLabel, gScale, solarWindState, darkness, assess,
  ovationAround, STALE_AFTER_MS,
} from '../space.js';
import { HttpError } from '../validate.js';

export const spaceRouter = Router();

const iso = t => (t === null || t === undefined ? null : new Date(t).toISOString());

// Lähteen haku virheen kanssa: { data, fetchedAt, stale } tai { error }
const attempt = async p => {
  try {
    return await p;
  } catch (e) {
    return { error: e.message };
  }
};

// Vanhentunut: haku epäonnistui (palvellaan välimuistista) tai mittaus on yli 10 min vanha
const isStale = (r, t, now, limit = STALE_AFTER_MS) => !!r.stale || t === null || now - t > limit;
// GOES-protonit tulevat 5 min välein ja viiveellä: 10 min raja antaisi jatkuvasti vääriä varoituksia
const PROTON_STALE_MS = 20 * 60 * 1000;

function locationOut(l) {
  return { id: l.id, name: l.name, lat: l.lat, lon: l.lon };
}

async function requireLocation() {
  const loc = await getActiveLocation();
  if (!loc) throw new HttpError(409, 'Aktiivista sijaintia ei ole');
  return loc;
}

spaceRouter.get('/now', async (_req, res) => {
  const now = Date.now();
  const [s, loc] = await Promise.all([getSettings(), requireLocation()]);
  const [speedR, bzR, rtswMagR, rtswWindR, magR, protR, kpR, cloudR] = await Promise.all([
    attempt(noaa.getSpeed()), attempt(noaa.getBz()), attempt(noaa.getRtswMag()), attempt(noaa.getRtswWind()),
    attempt(noaa.getMagnetometer()), attempt(noaa.getProtons()), attempt(noaa.getKp()),
    attempt(getCloud(loc.lat, loc.lon)),
  ]);
  const errors = {};
  const note = (name, r) => { if (r.error) errors[name] = r.error; };
  note('nopeus', speedR); note('bz', bzR); note('bz_sarja', rtswMagR); note('nopeus_sarja', rtswWindR);
  note('magnetometri', magR); note('protonit', protR); note('kp', kpR); note('pilvisyys', cloudR);

  // Aurinkotuuli: yhteenvetosyöte, varalla minuuttisarjan viimeisin arvo
  const lastOf = r => r.data?.filter(x => x.value !== null).at(-1) ?? null;
  const windLast = lastOf(rtswWindR);
  const magLast = lastOf(rtswMagR);
  const speed = speedR.data?.value ?? windLast?.value ?? null;
  const speedT = speedR.data?.value != null ? speedR.data.t : windLast?.t ?? null;
  const bz = bzR.data?.value ?? magLast?.value ?? null;
  const bzT = bzR.data?.value != null ? bzR.data.t : magLast?.t ?? null;
  const swT = speedT !== null && bzT !== null ? Math.min(speedT, bzT) : speedT ?? bzT;

  const sustained = rtswMagR.data
    ? sustainedBz(rtswMagR.data, { threshold: s.bz_threshold, minutes: s.sustained_minutes })
    : { sustained: false, coverage: 0, available: false };
  const sw = solarWindState({ speed, bz, sustained: sustained.sustained }, s);

  const mag = magR.data ? magnetic(magR.data, { baselineHours: s.baseline_hours }) : null;
  const level = mag?.delta_x == null ? null
    : mag.delta_x <= s.dx_alert ? 'voimakas lahti' : mag.delta_x <= s.dx_warn ? 'lahti' : null;

  const prot = protR.data?.filter(r => r.e10 !== null || r.e100 !== null).at(-1) ?? null;
  const kp = kpR.data?.at(-1) ?? null;
  const kpLbl = kp ? kpLabel(kp.value, kp.code) : null;

  const cloudNow = cloudR.data ? cloudAt(cloudR.data, now) : null;
  const dark = darkness(loc.lat, loc.lon, s.sun_max_elevation, now);

  res.json({
    generated_at: iso(now),
    location: locationOut(loc),
    settings: s,
    solar_wind: {
      speed_kms: speed, bz_nt: bz, time: iso(swT),
      speed_time: iso(speedT), bz_time: iso(bzT),
      source: magLast?.source ?? windLast?.source ?? null,
      stale: isStale({ stale: speedR.stale || bzR.stale }, swT, now),
      arrival_min: arrivalMinutes(speed),
    },
    sustained,
    solar_wind_state: sw,
    protons: prot ? {
      flux_10mev_pfu: prot.e10, flux_100mev_pfu: prot.e100, time: iso(prot.t),
      stale: isStale(protR, prot.t, now, PROTON_STALE_MS),
    } : null,
    kp: kp ? {
      value: kp.value, label: kpLbl, g_scale: gScale(kpLbl), time: iso(kp.t), source: kpR.source,
      stale: !!kpR.stale,
    } : null,
    magnetic: mag ? {
      satellite: mag.satellite, baseline: mag.baseline, hp: mag.hp, delta_x: mag.delta_x, dxdt: mag.dxdt,
      level, time: iso(mag.t), stale: isStale(magR, mag.t, now),
      series: mag.series.map(({ t, ...rest }) => ({ time: iso(t), ...rest })),
    } : null,
    cloud: { now_pct: cloudNow?.pct ?? null, time: iso(cloudNow?.t), stale: !!cloudR.stale },
    darkness: { ...dark, dark_from: iso(dark.dark_from) },
    assessment: assess({
      sw, speed, bz, deltaX: mag?.delta_x ?? null, dark: dark.dark, cloudPct: cloudNow?.pct ?? null,
    }, s),
    errors,
  });
});

spaceRouter.get('/cloud', async (_req, res) => {
  const loc = await requireLocation();
  const r = await getCloud(loc.lat, loc.lon).catch(e => {
    throw new HttpError(502, `Pilvisyysdataa ei saatu: ${e.message}`);
  });
  const now = cloudAt(r.data, Date.now());
  res.json({
    location: locationOut(loc),
    now_pct: now?.pct ?? null,
    points: r.data.map(p => ({ time: iso(p.t), pct: p.pct })),
    stale: !!r.stale,
    fetched_at: iso(r.fetchedAt),
    source: 'Ilmatieteen laitos, HARMONIE-malli (CC BY 4.0)',
  });
});

spaceRouter.get('/aurora-oval', async (_req, res) => {
  const loc = await requireLocation();
  const r = await noaa.getOvation().catch(e => {
    throw new HttpError(502, `OVATION-dataa ei saatu: ${e.message}`);
  });
  res.json({
    location: locationOut(loc),
    observation_time: iso(r.data.observation_time),
    forecast_time: iso(r.data.forecast_time),
    points: ovationAround(r.data.coordinates, loc.lat, loc.lon),
    stale: !!r.stale,
    fetched_at: iso(r.fetchedAt),
  });
});
