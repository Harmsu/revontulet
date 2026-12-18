// API-testit speksin sääntöjä vasten (kertakäyttöinen testikanta, NOAA/FMI fixtuureista)
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, authed, reset, pool, countRows, fixtureOverrides } from './helpers.js';
import { cached } from '../src/sources/cache.js';

let a;
beforeEach(async () => {
  await reset();
  a = await authed();
});
afterAll(() => pool.end());

const HOUR = 3600 * 1000;
const ago = ms => new Date(Date.now() - ms).toISOString();

async function location(name, lat = 61.5, lon = 23.8) {
  const r = await a.post('/api/locations').send({ name, lat, lon });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
}
async function sighting(body) {
  const r = await a.post('/api/sightings').send({ observed_at: ago(5 * 60000), seen: true, ...body });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
}

describe('kirjautuminen', () => {
  it('suojaa API:n ja hylkää väärän salasanan', async () => {
    for (const p of ['/api/now', '/api/cloud', '/api/aurora-oval', '/api/sightings', '/api/settings', '/api/backup/json']) {
      expect((await api().get(p)).status, p).toBe(401);
    }
    expect((await api().get('/api/now').set('Authorization', 'Bearer roskaa')).status).toBe(401);
    const bad = await api().post('/api/auth/login').send({ username: process.env.TEST_USERNAME, password: 'väärä' });
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe('Väärä tunnus tai salasana');
  });
  it('tuntematon API-polku on 404 eikä 500', async () => {
    expect((await a.get('/api/olematon')).status).toBe(404);
  });
});

describe('/api/now', () => {
  it('kokoaa tilanteen fixtuureista', async () => {
    const r = await a.get('/api/now');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const b = r.body;
    expect(b.location).toMatchObject({ name: 'Oulu', lat: 65.01236, lon: 25.46816 });
    expect(b.solar_wind).toMatchObject({ speed_kms: 445, bz_nt: -3, arrival_min: 56, stale: false, source: 'SOLAR1' });
    expect(b.kp).toMatchObject({ value: 0.67, label: '1-', g_scale: null, source: '1m' });
    expect(b.protons.flux_10mev_pfu).toBeGreaterThan(0);
    expect(b.magnetic.series.length).toBeGreaterThan(80);
    expect(b.magnetic.series.at(-1)).toEqual(expect.objectContaining({ time: expect.any(String), hp: expect.any(Number) }));
    expect(b.cloud.now_pct).toBe(100);
    expect(b.darkness).toEqual(expect.objectContaining({ sun_elevation: expect.any(Number), dark: expect.any(Boolean) }));
    expect(b.solar_wind_state.state).toBe('rauhallinen');
    expect(b.assessment.state).toBe('rauhallinen');
    expect(b.assessment.reason).toMatch(/pilvistä \(100 %\)/);
    expect(b.errors).toEqual({});
  });
  it('kynnysasetukset vaikuttavat tilaan', async () => {
    // Fixtuurissa Bz on ollut noin -3…-5 nT ja nopeus 445 km/s
    await a.put('/api/settings').send({ bz_threshold: -1, speed_threshold: 400, sustained_minutes: 5 });
    expect((await a.get('/api/now')).body.solar_wind_state.state).toBe('aktiivinen');
  });
  it('epäonnistunut lähde: ei keksittyjä arvoja, virhe kerrotaan', async () => {
    for (const f of ['solar-wind-speed.json', 'rtsw_wind_1m.json']) fixtureOverrides.set(f, new Error('HTTP 503'));
    const b = (await a.get('/api/now')).body;
    expect(b.solar_wind.speed_kms).toBeNull();
    expect(b.solar_wind.arrival_min).toBeNull();
    expect(b.errors).toMatchObject({ nopeus: 'HTTP 503', nopeus_sarja: 'HTTP 503' });
  });
  it('Kp: varasyöte, kun 1 min -syöte ei toimi', async () => {
    fixtureOverrides.set('planetary_k_index_1m.json', new Error('HTTP 404'));
    const b = (await a.get('/api/now')).body;
    expect(b.kp).toMatchObject({ source: '3h' });
    expect(b.kp.value).toBeGreaterThanOrEqual(0);
  });
  it('vanha mittaus merkitään vanhentuneeksi', async () => {
    fixtureOverrides.set('solar-wind-speed.json', JSON.stringify([{ proton_speed: 450, time_tag: ago(30 * 60000) }]));
    expect((await a.get('/api/now')).body.solar_wind.stale).toBe(true);
  });
});

describe('välimuisti', () => {
  it('epäonnistunut haku palvelee viimeisintä arvoa merkinnällä stale', async () => {
    const ok = await cached('t1', 0, async () => 42);
    expect(ok).toMatchObject({ data: 42, stale: false });
    const st = await cached('t1', 0, async () => { throw new Error('alhaalla'); });
    expect(st).toMatchObject({ data: 42, stale: true, error: 'alhaalla' });
    await expect(cached('t2', 0, async () => { throw new Error('ei mitään'); })).rejects.toThrow('ei mitään');
  });
  it('samanaikaiset pyynnöt jakavat yhden haun', async () => {
    let calls = 0;
    const load = () => new Promise(r => setTimeout(() => r(++calls), 20));
    const [x, y] = await Promise.all([cached('t3', 1000, load), cached('t3', 1000, load)]);
    expect([x.data, y.data, calls]).toEqual([1, 1, 1]);
  });
});

describe('/api/cloud ja /api/aurora-oval', () => {
  it('pilvisyys nyt ja 6 tuntia eteenpäin', async () => {
    const r = await a.get('/api/cloud');
    expect(r.status).toBe(200);
    expect(r.body.points.length).toBeGreaterThanOrEqual(7);
    expect(r.body.source).toMatch(/Ilmatieteen laitos/);
  });
  it('FMI:n virhe ilman välimuistia -> selkeä virhe', async () => {
    fixtureOverrides.set('fmi-cloud.xml', new Error('HTTP 500'));
    const r = await a.get('/api/cloud');
    expect(r.status).toBe(502);
    expect(r.body.error).toMatch(/Pilvisyysdataa ei saatu/);
  });
  it('soikio rajattuna aktiivisen sijainnin ympärille', async () => {
    const r = await a.get('/api/aurora-oval');
    expect(r.status).toBe(200);
    expect(r.body.forecast_time).toEqual(expect.any(String));
    expect(r.body.points.length).toBeGreaterThan(0);
    for (const [lat, lon, v] of r.body.points) {
      expect(Math.abs(lat - 65.01)).toBeLessThanOrEqual(12);
      expect(Math.abs(lon - 25.47)).toBeLessThanOrEqual(25);
      expect(v).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('sijainnit', () => {
  it('lisäys, muokkaus ja aktivointi: täsmälleen yksi aktiivinen', async () => {
    const t = await location('Tampere');
    expect(t.is_active).toBe(false);
    expect((await a.put(`/api/locations/${t.id}`).send({ name: 'Tampere, Pyynikki' })).body.name).toBe('Tampere, Pyynikki');
    await a.post(`/api/locations/${t.id}/activate`);
    const list = (await a.get('/api/locations')).body;
    expect(list.filter(l => l.is_active).map(l => l.name)).toEqual(['Tampere, Pyynikki']);
    expect((await a.get('/api/now')).body.location.name).toBe('Tampere, Pyynikki');
  });
  it('validointi', async () => {
    expect((await a.post('/api/locations').send({ name: '', lat: 1, lon: 1 })).status).toBe(400);
    expect((await a.post('/api/locations').send({ name: 'X', lat: 91, lon: 1 })).status).toBe(400);
    expect((await a.post('/api/locations').send({ name: 'X', lat: '61,5', lon: '23,8' })).body.lat).toBe(61.5);
  });
  it('aktiivista ei voi poistaa; poisto säilyttää havainnon sijaintitiedot', async () => {
    const t = await location('Tampere');
    const s = await sighting({ location_id: t.id });
    expect((await a.delete('/api/locations/1')).status).toBe(409);
    expect((await a.delete(`/api/locations/${t.id}`)).status).toBe(204);
    const after = (await a.get(`/api/sightings/${s.id}`)).body;
    expect(after).toMatchObject({ location_id: null, location_name: 'Tampere', lat: 61.5, lon: 23.8 });
  });
});

describe('asetukset', () => {
  it('oletukset speksin mukaan', async () => {
    expect((await a.get('/api/settings')).body).toMatchObject({
      bz_threshold: -7, speed_threshold: 500, sustained_minutes: 15, baseline_hours: 6, dx_warn: -120,
      dx_alert: -300, cloud_max_pct: 30, sun_max_elevation: -12, aperture_g: 3, click_rate_cap_hz: 30,
      santa_card_enabled: true,
    });
  });
  it('muokkaus, validointi ja palautus oletuksiin', async () => {
    expect((await a.put('/api/settings').send({ aperture_g: '4,5' })).body.aperture_g).toBe(4.5);
    expect((await a.put('/api/settings').send({ cloud_max_pct: 150 })).status).toBe(400);
    expect((await a.put('/api/settings').send({ tuntematon: 1 })).status).toBe(400);
    expect((await a.put('/api/settings').send({ dx_alert: -50 })).status).toBe(400);
    expect((await a.post('/api/settings/reset')).body.aperture_g).toBe(3);
  });
  it('Joulupukki-kortin kytkin: tallennus, validointi, oletus ja /api/now', async () => {
    expect((await a.put('/api/settings').send({ santa_card_enabled: false })).body.santa_card_enabled).toBe(false);
    expect((await a.get('/api/now')).body.settings.santa_card_enabled).toBe(false);
    expect((await a.put('/api/settings').send({ santa_card_enabled: 'ei' })).status).toBe(400);
    expect((await a.put('/api/settings').send({ santa_card_enabled: 0 })).status).toBe(400);
    expect((await a.post('/api/settings/reset')).body.santa_card_enabled).toBe(true);
  });
});

describe('päiväkirja', () => {
  it('tuore havainto saa snapshotin ja pilvisyyden', async () => {
    const s = await sighting({ intensity: 3, sky: 'selkea', notes: 'Koronaa idässä' });
    expect(s).toMatchObject({ location_name: 'Oulu', location_id: 1, seen: true, intensity: 3, cloud_forecast_pct: 100 });
    expect(s.space_snapshot).toMatchObject({
      speed_kms: expect.any(Number), bz_nt: expect.any(Number), proton_flux_10mev_pfu: expect.any(Number),
      delta_x_nt: expect.any(Number), kp: expect.any(Number), source_time: expect.any(String),
    });
    expect(Object.keys(s.space_snapshot).sort()).toEqual([
      'bz_nt', 'delta_x_nt', 'dxdt_nt_per_min', 'kp', 'proton_flux_100mev_pfu', 'proton_flux_10mev_pfu',
      'source_time', 'speed_kms',
    ]);
  });
  it('yli 3 h vanha: ei pilvisyyttä; yli 24 h: ei snapshotia', async () => {
    const s5 = await sighting({ observed_at: ago(5 * HOUR) });
    expect(s5.cloud_forecast_pct).toBeNull();
    expect(s5.space_snapshot.speed_kms).toEqual(expect.any(Number));
    const old = await sighting({ observed_at: '2026-01-10T20:00:00+02:00' });
    expect(old.space_snapshot).toBeNull();
    expect(old.cloud_forecast_pct).toBeNull();
  });
  it('lähteiden virhe: snapshotin kentät null, tallennus onnistuu', async () => {
    for (const f of ['rtsw_wind_1m.json', 'rtsw_mag_1m.json']) fixtureOverrides.set(f, new Error('HTTP 503'));
    const s = await sighting({});
    expect(s.space_snapshot).toMatchObject({ speed_kms: null, bz_nt: null, source_time: null });
  });
  it('voimakkuus vain kun näkyi; ei näkynyt on sallittu', async () => {
    expect((await a.post('/api/sightings').send({ observed_at: ago(0), seen: false, intensity: 2 })).status).toBe(400);
    const no = await sighting({ seen: false });
    expect(no.intensity).toBeNull();
    expect((await a.post('/api/sightings').send({ observed_at: ago(0), seen: true, intensity: 6 })).status).toBe(400);
    expect((await a.post('/api/sightings').send({ observed_at: ago(0), seen: true, sky: 'sateinen' })).status).toBe(400);
    expect((await a.post('/api/sightings').send({ observed_at: '2026-12-15 20:00', seen: true })).status).toBe(400);
    expect((await a.post('/api/sightings').send({ observed_at: ago(-HOUR), seen: true })).status).toBe(400);
  });
  it('muokkaus ei ylikirjoita snapshotia; seen=false nollaa voimakkuuden', async () => {
    const s = await sighting({ intensity: 4 });
    const r = await a.put(`/api/sightings/${s.id}`).send({ seen: false, notes: 'Olikin pilvi', observed_at: ago(2 * HOUR) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ seen: false, intensity: null, notes: 'Olikin pilvi' });
    expect(r.body.space_snapshot).toEqual(s.space_snapshot);
    expect(r.body.cloud_forecast_pct).toBe(s.cloud_forecast_pct);
  });
  it('lista uusin ensin, suodatus ja poisto', async () => {
    const s1 = await sighting({ observed_at: ago(3 * HOUR) });
    const s2 = await sighting({ observed_at: ago(HOUR), seen: false });
    expect((await a.get('/api/sightings')).body.map(s => s.id)).toEqual([s2.id, s1.id]);
    expect((await a.get('/api/sightings?seen=true')).body.map(s => s.id)).toEqual([s1.id]);
    expect((await a.get('/api/sightings?seen=false')).body.map(s => s.id)).toEqual([s2.id]);
    expect((await a.delete(`/api/sightings/${s1.id}`)).status).toBe(204);
    expect((await a.get(`/api/sightings/${s1.id}`)).status).toBe(404);
  });
  it('tilastot: määrä, osuus ja mediaanit', async () => {
    const put = (id, snap) => pool.query('UPDATE sightings SET space_snapshot = $1 WHERE id = $2', [JSON.stringify(snap), id]);
    const ids = [];
    for (const seen of [true, true, true, false]) ids.push((await sighting({ seen, observed_at: ago(26 * HOUR) })).id);
    await put(ids[0], { bz_nt: -10, speed_kms: 600 });
    await put(ids[1], { bz_nt: -6, speed_kms: 500 });
    await put(ids[3], { bz_nt: 2, speed_kms: 350 });
    const st = (await a.get('/api/sightings/stats')).body;
    expect(st).toMatchObject({ total: 4, seen_share: 0.75 });
    expect(st.seen).toMatchObject({ count: 3, median_bz: -8, n_bz: 2, median_speed: 550 });
    expect(st.not_seen).toMatchObject({ count: 1, median_bz: 2, median_speed: 350 });
    await pool.query('DELETE FROM sightings');
    expect((await a.get('/api/sightings/stats')).body).toMatchObject({ total: 0, seen_share: null });
  });
});

describe('vienti ja palautus', () => {
  async function fill() {
    const t = await location('Tampere');
    await sighting({ intensity: 5, notes: 'Rivi 1\n"lainaus"; puolipiste' });
    await sighting({ location_id: t.id, seen: false, observed_at: ago(2 * HOUR) });
    await a.put('/api/settings').send({ aperture_g: 7.5 });
    return t;
  }

  it('JSON-varmuuskopio: rakenne, tiedostonimi, ei salaisuuksia', async () => {
    await fill();
    const r = await a.get('/api/backup/json');
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).toMatch(/revontulet-varmuuskopio-\d{4}-\d{2}-\d{2}\.json/);
    expect(r.body).toMatchObject({ format_version: 1, exported_at: expect.any(String) });
    expect(r.body.locations).toHaveLength(2);
    expect(r.body.sightings).toHaveLength(2);
    expect(r.body.settings.aperture_g).toBe(7.5);
    expect(r.body.sightings[1].space_snapshot).toBeTruthy();
    const text = JSON.stringify(r.body);
    for (const secret of [process.env.JWT_SECRET, process.env.TEST_PASSWORD, process.env.APP_PASSWORD_HASH]) {
      expect(text).not.toContain(secret);
    }
  });

  it('CSV: puolipiste, desimaalipilkku, BOM ja snapshot omina sarakkeina', async () => {
    await fill();
    const r = await a.get('/api/backup/csv');
    expect(r.headers['content-type']).toMatch(/text\/csv/);
    expect(r.text.charCodeAt(0)).toBe(0xfeff);
    const [head, first] = r.text.slice(1).split('\r\n');
    expect(head).toBe('havaintoaika;sijainti;lat;lon;näkyi;voimakkuus;taivas;muistiinpanot;pilvisyysennuste_pct;'
      + 'speed_kms;bz_nt;proton_flux_10mev_pfu;proton_flux_100mev_pfu;delta_x_nt;dxdt_nt_per_min;kp;source_time');
    expect(first).toMatch(/^\d{1,2}\.\d{1,2}\.\d{4} klo \d{2}\.\d{2};Tampere;61,5;23,8;ei;;/);
    expect(r.text).toContain('"Rivi 1\n""lainaus""; puolipiste"');
  });

  it('palautus korvaa kaiken ja kartoittaa location_id:t uusiin id:hin', async () => {
    const t = await fill();
    const backup = (await a.get('/api/backup/json')).body;
    // Muutetaan nykyistä dataa palautuksen jälkeen korvattavaksi
    await sighting({ notes: 'poistuu' });
    await a.put('/api/settings').send({ aperture_g: 1 });
    // Id:t vaihdetaan, jotta kartoitus näkyy
    backup.locations = backup.locations.map(l => ({ ...l, id: l.id + 100 }));
    backup.sightings = backup.sightings.map(s => ({ ...s, location_id: s.location_id && s.location_id + 100 }));
    const r = await a.post('/api/backup/restore').send(backup);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toEqual({ locations: 2, sightings: 2 });
    const sightings = (await a.get('/api/sightings')).body;
    expect(sightings.map(s => s.notes)).not.toContain('poistuu');
    const tampere = (await a.get('/api/locations')).body.find(l => l.name === 'Tampere');
    expect(sightings.find(s => s.location_name === 'Tampere').location_id).toBe(tampere.id);
    expect(tampere.id).toBeLessThan(100);
    expect((await a.get('/api/settings')).body.aperture_g).toBe(7.5);
    expect(t.name).toBe('Tampere');
  });

  it('Joulupukki-välilehden asetus kulkee varmuuskopiossa; vanhassa kopiossa puuttuva kenttä = true', async () => {
    await a.put('/api/settings').send({ santa_card_enabled: false });
    const backup = (await a.get('/api/backup/json')).body;
    expect(backup.settings.santa_card_enabled).toBe(false);
    await a.put('/api/settings').send({ santa_card_enabled: true });
    expect((await a.post('/api/backup/restore').send(backup)).status).toBe(200);
    expect((await a.get('/api/settings')).body.santa_card_enabled).toBe(false);
    const { santa_card_enabled: _s, ...oldSettings } = backup.settings;
    expect((await a.post('/api/backup/restore').send({ ...backup, settings: oldSettings })).status).toBe(200);
    expect((await a.get('/api/settings')).body.santa_card_enabled).toBe(true);
    const r = await a.post('/api/backup/restore').send({ ...backup, settings: { ...backup.settings, santa_card_enabled: 'kyllä' } });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Asetukset: Joulupukki-välilehti/);
  });

  it('virheellinen tiedosto hylätään eikä nykyistä dataa muuteta', async () => {
    await fill();
    const good = (await a.get('/api/backup/json')).body;
    const bad = [
      [{ ...good, format_version: 2 }, /versio/],
      [{ ...good, locations: good.locations.map(l => ({ ...l, is_active: true })) }, /täsmälleen yksi aktiivinen/],
      [{ ...good, sightings: [{ ...good.sightings[0], intensity: 9 }] }, /Havainto 1: Voimakkuus/],
      [{ ...good, sightings: [{ ...good.sightings[0], sky: 'sumu' }] }, /Taivas/],
      [{ ...good, sightings: [{ ...good.sightings[0], location_id: 999 }] }, /location_id 999/],
      [{ ...good, settings: { ...good.settings, cloud_max_pct: 'paljon' } }, /Asetukset/],
      [{ hello: 'world' }, /versio/],
      [[], /ei ole/],
    ];
    for (const [body, msg] of bad) {
      const r = await a.post('/api/backup/restore').send(body);
      expect(r.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(r.body.error).toMatch(msg);
    }
    expect(await countRows('sightings')).toBe(2);
    expect(await countRows('locations')).toBe(2);
    expect((await a.get('/api/settings')).body.aperture_g).toBe(7.5);
  });

  it('tietokantavirhe kesken palautuksen perutaan kokonaan', async () => {
    await fill();
    const good = (await a.get('/api/backup/json')).body;
    // Läpäisee validoinnin, mutta kaatuu kannan rajoitteeseen (NUMERIC(5,1) ylivuoto)
    good.sightings[1].space_snapshot = null;
    good.sightings.push({ ...good.sightings[0], cloud_forecast_pct: 99.99, notes: 'ok' });
    good.locations.push({ ...good.locations[0], id: 555, is_active: false, lat: 89.999999 });
    await pool.query(`ALTER TABLE sightings ADD CONSTRAINT test_block CHECK (notes IS DISTINCT FROM 'ok')`);
    try {
      const r = await a.post('/api/backup/restore').send(good);
      expect(r.status).toBe(400);
    } finally {
      await pool.query('ALTER TABLE sightings DROP CONSTRAINT test_block');
    }
    expect(await countRows('sightings')).toBe(2);
    expect(await countRows('locations')).toBe(2);
  });
});
