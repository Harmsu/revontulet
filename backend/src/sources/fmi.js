// Ilmatieteen laitoksen avoin data: pilvisyysennuste pisteelle (HARMONIE, TotalCloudCover).
// DescribeStoredQueries 15.12.2026: latlon tuettu, yksikkö prosentti (0–100).
import { XMLParser } from 'fast-xml-parser';
import { fetchText } from './http.js';
import { cached } from './cache.js';

const WFS = 'https://opendata.fmi.fi/wfs';
export const STORED_QUERY = 'fmi::forecast::harmonie::surface::point::timevaluepair';
const TTL = 15 * 60 * 1000;
const HOUR = 3600 * 1000;

const parser = new XMLParser({ removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false });

const toList = v => (Array.isArray(v) ? v : v === undefined ? [] : [v]);

// Palauttaa [{ t (ms, UTC), pct }] aikajärjestyksessä. NaN-arvot -> null.
export function parseCloudXml(xml) {
  const doc = parser.parse(xml);
  if (doc.ExceptionReport) {
    const text = doc.ExceptionReport?.Exception?.ExceptionText;
    throw new Error(`FMI: ${toList(text).join(' ') || 'virhe'}`);
  }
  const members = toList(doc.FeatureCollection?.member);
  const points = [];
  for (const m of members) {
    const series = m.PointTimeSeriesObservation?.result?.MeasurementTimeseries;
    for (const p of toList(series?.point)) {
      const tvp = p.MeasurementTVP;
      const t = Date.parse(String(tvp?.time ?? '').trim());
      const v = Number(String(tvp?.value ?? '').trim());
      if (Number.isNaN(t)) continue;
      points.push({ t, pct: Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null });
    }
  }
  return points.sort((a, b) => a.t - b.t);
}

export const floorHour = ms => Math.floor(ms / HOUR) * HOUR;
// Välimuistiavain: sijainti pyöristettynä 0,1 asteeseen
const round1 = x => Math.round(Number(x) * 10) / 10;

export function cloudUrl(lat, lon, startMs, hours) {
  const p = new URLSearchParams({
    service: 'WFS', version: '2.0.0', request: 'getFeature', storedquery_id: STORED_QUERY,
    latlon: `${round1(lat)},${round1(lon)}`, parameters: 'TotalCloudCover', timestep: '60',
    starttime: new Date(startMs).toISOString().replace('.000Z', 'Z'),
    endtime: new Date(startMs + hours * HOUR).toISOString().replace('.000Z', 'Z'),
  });
  return `${WFS}?${p}`;
}

// Pilvisyys tunneittain alkaen tasatunnista startMs (oletus: kuluva tunti), hours tuntia eteenpäin
export function getCloud(lat, lon, { startMs = floorHour(Date.now()), hours = 6 } = {}) {
  const key = `cloud:${round1(lat)},${round1(lon)}:${startMs}:${hours}`;
  return cached(key, TTL, async () => parseCloudXml(await fetchText(cloudUrl(lat, lon, startMs, hours))));
}

// Lähin tunti annettuun hetkeen (enintään 90 min päässä)
export function cloudAt(points, ms) {
  let best = null;
  for (const p of points) {
    if (p.pct === null) continue;
    if (!best || Math.abs(p.t - ms) < Math.abs(best.t - ms)) best = p;
  }
  return best && Math.abs(best.t - ms) <= 90 * 60 * 1000 ? best : null;
}
