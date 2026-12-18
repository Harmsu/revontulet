// Laskentasäännöt speksiä vasten (puhtaat funktiot, ei tietokantaa)
import { describe, it, expect } from 'vitest';
import {
  median, magnetic, sustainedBz, arrivalMinutes, kpLabel, gScale, solarWindState, darkness, assess, ovationAround,
} from '../src/space.js';
import { parseSummary, parseRtsw, parseKp1m, parseKp3h, parseProtons, parseTime } from '../src/sources/noaa.js';
import { parseCloudXml } from '../src/sources/fmi.js';

const S = {
  bz_threshold: -7, speed_threshold: 500, sustained_minutes: 15, baseline_hours: 6,
  dx_warn: -120, dx_alert: -300, cloud_max_pct: 30, sun_max_elevation: -12,
};
const MIN = 60000;
const T0 = Date.parse('2026-12-15T18:00:00Z');

describe('NOAA-jäsentimet', () => {
  it('summary hyväksyy numerot, merkkijonot, taulukon ja yksittäisen olion', () => {
    expect(parseSummary([{ proton_speed: 445, time_tag: '2026-12-15T09:09:00Z' }], 'proton_speed').value).toBe(445);
    expect(parseSummary({ proton_speed: '512.5', time_tag: '2026-12-15T09:09:00' }, 'proton_speed')).toEqual({
      value: 512.5, t: Date.parse('2026-12-15T09:09:00Z'),
    });
    expect(parseSummary([{ Bz: '-3', time_tag: 'x' }], 'bz_gsm', 'Bz').value).toBe(-3);
    expect(parseSummary([], 'proton_speed').value).toBeNull();
  });
  it('aikaleima ilman aikavyöhykettä on UTC', () => {
    expect(parseTime('2026-12-15T03:14:00')).toBe(Date.parse('2026-12-15T03:14:00Z'));
  });
  it('RTSW: vain aktiivinen lähde, aikajärjestyksessä', () => {
    const rows = parseRtsw([
      { time_tag: '2026-12-15T09:10:00', active: true, source: 'SOLAR1', bz_gsm: -4.8 },
      { time_tag: '2026-12-15T09:10:01', active: false, source: 'IMAP', bz_gsm: -9 },
      { time_tag: '2026-12-15T09:09:00', active: true, source: 'SOLAR1', bz_gsm: '-4.1' },
    ], 'bz_gsm');
    expect(rows.map(r => r.value)).toEqual([-4.1, -4.8]);
  });
  it('Kp: 1 min -syöte ja 3 h -syöte (oliot ja vanha taulukkomuoto)', () => {
    expect(parseKp1m([{ time_tag: '2026-12-15T09:11:00', kp_index: 1, estimated_kp: 0.67, kp: '1M' }])[0])
      .toMatchObject({ value: 0.67, code: '1M' });
    expect(parseKp3h([{ time_tag: '2026-12-08T00:00:00', Kp: 1.33 }])[0].value).toBe(1.33);
    expect(parseKp3h([['time_tag', 'Kp'], ['2026-12-08 00:00:00.000', '2.67']])[0].value).toBe(2.67);
  });
  it('protonit yhdistetään energioittain', () => {
    const r = parseProtons([
      { time_tag: '2026-12-15T09:00:00Z', energy: '>=10 MeV', flux: 0.24 },
      { time_tag: '2026-12-15T09:00:00Z', energy: '>=100 MeV', flux: '0.2' },
      { time_tag: '2026-12-15T09:00:00Z', energy: '>=1 MeV', flux: 9 },
    ]);
    expect(r).toEqual([{ t: Date.parse('2026-12-15T09:00:00Z'), e10: 0.24, e100: 0.2 }]);
  });
});

describe('FMI-pilvisyys', () => {
  it('jäsentää WaterML:n ja NaN -> null', () => {
    const xml = `<wfs:FeatureCollection xmlns:wfs="a" xmlns:omso="b" xmlns:om="c" xmlns:wml2="d"><wfs:member>
      <omso:PointTimeSeriesObservation><om:result><wml2:MeasurementTimeseries>
      <wml2:point><wml2:MeasurementTVP><wml2:time>2026-12-15T10:00:00Z</wml2:time><wml2:value>87.5</wml2:value></wml2:MeasurementTVP></wml2:point>
      <wml2:point><wml2:MeasurementTVP><wml2:time>2026-12-15T11:00:00Z</wml2:time><wml2:value>NaN</wml2:value></wml2:MeasurementTVP></wml2:point>
      </wml2:MeasurementTimeseries></om:result></omso:PointTimeSeriesObservation></wfs:member></wfs:FeatureCollection>`;
    expect(parseCloudXml(xml)).toEqual([
      { t: Date.parse('2026-12-15T10:00:00Z'), pct: 87.5 },
      { t: Date.parse('2026-12-15T11:00:00Z'), pct: null },
    ]);
  });
  it('FMI:n virhe heitetään', () => {
    expect(() => parseCloudXml('<ExceptionReport><Exception><ExceptionText>Invalid latlon</ExceptionText></Exception></ExceptionReport>'))
      .toThrow(/Invalid latlon/);
  });
});

describe('magneettinen poikkeama', () => {
  const rows = (hps, sat = 19) => hps.map((hp, i) => ({ t: T0 + i * MIN, satellite: sat, hp, he: 1, hn: 2 }));
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([null])).toBeNull();
  });
  it('delta_X = Hp - mediaani, dX/dt = ero edelliseen minuuttiin', () => {
    const m = magnetic(rows([100, 100, 100, 90, -60]), { baselineHours: 6 });
    expect(m.baseline).toBe(100);
    expect(m.delta_x).toBe(-160);
    expect(m.dxdt).toBe(-150);
  });
  it('perustaso vain baseline_hours ikkunasta', () => {
    const r = rows([0, 0, 0]).concat([{ t: T0 + 3 * 3600 * 1000, satellite: 19, hp: 50, he: 0, hn: 0 }]);
    expect(magnetic(r, { baselineHours: 1 }).baseline).toBe(50);
  });
  it('satelliitin vaihto: perustaso vain viimeisimmän satelliitin datasta', () => {
    const r = rows([500, 500, 500], 18).concat(rows([80, 80], 19).map(x => ({ ...x, t: x.t + 3 * MIN })));
    const m = magnetic(r, { baselineHours: 6 });
    expect(m.satellite).toBe(19);
    expect(m.baseline).toBe(80);
  });
  it('dX/dt puuttuu, jos edellinen minuutti puuttuu', () => {
    const r = [{ t: T0, satellite: 1, hp: 1 }, { t: T0 + 5 * MIN, satellite: 1, hp: 2 }];
    expect(magnetic(r, { baselineHours: 6 }).dxdt).toBeNull();
  });
});

describe('aurinkotuulen tila', () => {
  const series = (bzs) => bzs.map((value, i) => ({ t: T0 + i * MIN, value }));
  it('sustained vaatii Bz <= kynnys jokaisella minuutilla', () => {
    expect(sustainedBz(series(Array(15).fill(-8)), { threshold: -7, minutes: 15 }).sustained).toBe(true);
    expect(sustainedBz(series([...Array(14).fill(-8), -6]), { threshold: -7, minutes: 15 }).sustained).toBe(false);
    expect(sustainedBz(series([-6, ...Array(15).fill(-8)]), { threshold: -7, minutes: 15 }).sustained).toBe(true);
  });
  it('liian vähän dataa ikkunassa ei riitä', () => {
    expect(sustainedBz(series(Array(5).fill(-20)), { threshold: -7, minutes: 15 }).sustained).toBe(false);
    expect(sustainedBz([], { threshold: -7, minutes: 15 }).available).toBe(false);
  });
  it('taulukon tilat', () => {
    expect(solarWindState({ speed: 600, bz: -10, sustained: true }, S).state).toBe('aktiivinen');
    expect(solarWindState({ speed: 400, bz: -10, sustained: true }, S).state).toBe('valmiustila');
    expect(solarWindState({ speed: 600, bz: -1, sustained: false }, S).state).toBe('valmiustila');
    expect(solarWindState({ speed: 600, bz: 2, sustained: false }, S).state).toBe('rauhallinen');
    expect(solarWindState({ speed: null, bz: null, sustained: false }, S).state).toBe('rauhallinen');
  });
});

describe('saapumisarvio ja Kp', () => {
  it('L1 -> Maa speksin esimerkeillä', () => {
    expect(arrivalMinutes(500)).toBe(50);
    expect(arrivalMinutes(400)).toBe(63);
    expect(arrivalMinutes(800)).toBe(31);
    expect(arrivalMinutes(null)).toBeNull();
  });
  it('Kp-merkintä ja G-asteikko', () => {
    expect(kpLabel(0.67, '1M')).toBe('1-');
    expect(kpLabel(5, '5Z')).toBe('5');
    expect(kpLabel(4.67)).toBe('5-');
    expect(kpLabel(5.33)).toBe('5+');
    expect(gScale('4+')).toBeNull();
    expect(gScale('5')).toBe('G1');
    expect(gScale('6+')).toBe('G2');
    expect(gScale('7')).toBe('G3');
    expect(gScale('8-')).toBe('G4');
    expect(gScale('9-')).toBe('G4');
    expect(gScale('9')).toBe('G5');
  });
});

describe('pimeys', () => {
  it('Oulu joulukuun iltana pimeä, juhannusyönä ei pimeää', () => {
    expect(darkness(65.01, 25.47, -12, Date.parse('2026-12-15T19:00:00Z')).dark).toBe(true);
    const noon = darkness(65.01, 25.47, -12, Date.parse('2026-12-15T10:00:00Z'));
    expect(noon.dark).toBe(false);
    expect(noon.dark_from).toBeGreaterThan(Date.parse('2026-12-15T14:00:00Z'));
    const midsummer = darkness(65.01, 25.47, -12, Date.parse('2026-06-21T22:00:00Z'));
    expect(midsummer).toMatchObject({ dark: false, no_darkness: true, dark_from: null });
  });
});

describe('katsomisarvio', () => {
  const active = solarWindState({ speed: 600, bz: -10, sustained: true }, S);
  const calm = solarWindState({ speed: 400, bz: 2, sustained: false }, S);
  const standby = solarWindState({ speed: 400, bz: -10, sustained: true }, S);
  const base = { speed: 600, bz: -10, deltaX: 0, dark: true, cloudPct: 10 };

  it('aktiivinen + pimeä + selkeä -> katso', () => {
    const a = assess({ ...base, sw: active }, S);
    expect(a.state).toBe('katso');
    expect(a.title).toBe('Nyt kannattaa katsoa ulos');
    expect(a.reason).toMatch(/pimeää, pilvisyys 10 %/);
  });
  it('delta-X-lahti riittää laukaisijaksi', () => {
    const a = assess({ ...base, sw: calm, speed: 400, bz: 2, deltaX: -150 }, S);
    expect(a.state).toBe('katso');
    expect(a.reason).toMatch(/lahti \(ΔX −150 nT\)/);
    expect(assess({ ...base, sw: calm, deltaX: -350 }, S).reason).toMatch(/voimakas lahti/);
  });
  it('pilvisyys tai valoisuus estää -> valmiustila ja syy', () => {
    expect(assess({ ...base, sw: active, cloudPct: 80 }, S)).toMatchObject({ state: 'valmius', reason: 'Pilvistä (80 %).' });
    expect(assess({ ...base, sw: active, dark: false }, S)).toMatchObject({ state: 'valmius', reason: 'Ei pimeää.' });
    expect(assess({ ...base, sw: active, cloudPct: null }, S).reason).toBe('Pilvisyystieto puuttuu.');
  });
  it('aurinkotuulen valmiustila selkeällä taivaalla -> valmiustila, syynä puuttuva ehto', () => {
    const a = assess({ ...base, sw: standby, speed: 400 }, S);
    expect(a.state).toBe('valmius');
    expect(a.reason).toBe('Aurinkotuuli on hidas (400 km/s), Bz on ollut etelässä vähintään 15 min.');
  });
  it('rauhallinen: syy näytetään aina, ei sanaa ennuste', () => {
    const a = assess({ ...base, sw: calm, speed: 400, bz: 2 }, S);
    expect(a).toMatchObject({ state: 'rauhallinen', title: 'Rauhallista' });
    expect(a.reason).toMatch(/^Bz ei ole kääntynyt etelään/);
    for (const x of [a, assess({ ...base, sw: active }, S)]) expect(`${x.title} ${x.reason}`).not.toMatch(/ennust/i);
  });
});

describe('OVATION', () => {
  it('rajaa sijainnin ympäristöön, pudottaa heikot ja muuntaa pituusasteen', () => {
    const coords = [[25, 65, 10], [25, 65, 4], [359, 66, 20], [25, 40, 50], [100, 65, 50], [10, 70, 7]];
    expect(ovationAround(coords, 65, 20)).toEqual([[65, 25, 10], [66, -1, 20], [70, 10, 7]]);
  });
  it('180. pituuspiirin yli', () => {
    expect(ovationAround([[181, 65, 9], [179, 65, 9]], 65, 179)).toEqual([[65, 181, 9], [65, 179, 9]]);
  });
});
