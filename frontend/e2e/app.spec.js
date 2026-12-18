// Selaintestit speksin näkymiä vasten. Kuvakaappaukset: test-results/screens/ (tarkistusta varten).
import fs from 'node:fs';
import { test, expect, loginViaUi, expectNoHorizontalScroll } from './fixtures.js';

const shot = async (page, name, info) => {
  await page.screenshot({ path: `test-results/screens/${info.project.name}-${name}.png`, fullPage: true });
};

test('kirjautuminen: väärä salasana ja onnistunut kirjautuminen', async ({ page, credentials }, info) => {
  await page.goto('/');
  await loginViaUi(page, { ...credentials, password: 'väärä' });
  await expect(page.getByRole('alert')).toHaveText('Väärä tunnus tai salasana');
  await shot(page, 'login', info);
  await page.getByPlaceholder('Salasana').fill(credentials.password);
  await page.getByRole('button', { name: 'Kirjaudu' }).click();
  await expect(page.getByRole('heading', { name: 'Revontulet' })).toBeVisible();
});

test('Nyt: katsomisarvio, tilannepalkki, pilvisyys, pimeys ja ΔX', async ({ authedPage: page }, info) => {
  await page.goto('/#/');
  await expect(page.locator('.assess .title')).toHaveText('Rauhallista');
  await expect(page.locator('.assess .reason')).toContainText('pilvistä (100 %)');
  const bar = page.getByLabel('Tilannepalkki');
  await expect(bar).toContainText('445 km/s');
  await expect(bar).toContainText('−3,0 nT');
  await expect(bar).toContainText('etelään');
  await expect(bar).toContainText('1−');
  await expect(bar).toContainText('noin 56 min');
  await expect(bar).toContainText('L1 → Maa nykyisellä nopeudella');
  const cloud = page.getByLabel('Pilvisyys ja pimeys');
  await expect(cloud).toContainText('100 %');
  await expect(cloud).toContainText('Ilmatieteen laitos');
  await expect(cloud).toContainText(/Pimeää|Ei vielä pimeää|Ei pimeää/);
  await expect(page.getByLabel('Magneettinen poikkeama').locator('svg.spark')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Sijainti' })).toHaveValue('1');
  await expectNoHorizontalScroll(page);
  await shot(page, 'nyt', info);

  await page.getByRole('link', { name: /Minuuttidata/ }).click();
  await expect(page.getByRole('heading', { name: 'Minuuttidata' })).toBeVisible();
  const times = await page.locator('tbody tr td:first-child').allTextContents();
  expect(times.length).toBeGreaterThan(60);
  expect(times[0] > times[1] || times[1] === '23.59').toBe(true); // uusin ylhäällä
  await shot(page, 'minuutit', info);
});

test('sijainnin vaihto yläpalkista päivittää näkymän', async ({ authedPage: page, api }) => {
  await api.post('/api/locations', { name: 'Kilpisjärvi', lat: 69.05, lon: 20.79 });
  await page.goto('/#/');
  await page.reload();
  await expect(page.locator('.assess')).toBeVisible();
  await page.getByRole('combobox', { name: 'Sijainti' }).selectOption({ label: 'Kilpisjärvi' });
  await expect.poll(async () => (await api.get('/api/now')).location.name).toBe('Kilpisjärvi');
  await expect(page.getByRole('combobox', { name: 'Sijainti' })).toHaveValue('2');
});

test('Kartta: NOAA OVATION -soikio ja aikaleima', async ({ authedPage: page }, info) => {
  await page.goto('/#/map');
  await expect(page.getByRole('heading', { name: 'NOAA OVATION -malli' })).toBeVisible();
  await expect(page.getByText(/Ennusteaika \d+\.\d+\.\d{4} klo \d{2}\.\d{2}/)).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.locator('.leaflet-tooltip')).toHaveText('Oulu');
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
  await expectNoHorizontalScroll(page);
  await shot(page, 'kartta', info);
});

test('Kuuntele: λ = J × G, aukon säätö tallentuu, ääni käynnistyy', async ({ authedPage: page, api }, info) => {
  await page.goto('/#/listen');
  const now = await api.get('/api/now');
  const J = now.protons.flux_10mev_pfu;
  const fmt = v => v.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  await expect(page.locator('.geiger .rate')).toContainText(fmt(J * 3));
  await page.getByRole('button', { name: 'Suurenna aukkoa' }).click();
  await expect(page.locator('.stepper .val')).toHaveText('5');
  await expect(page.locator('.geiger .rate')).toContainText(fmt(J * 5));
  await expect.poll(async () => (await api.get('/api/settings')).aperture_g).toBe(5);
  await page.getByRole('button', { name: /Käynnistä ääni/ }).click();
  await expect(page.getByRole('button', { name: /Pysäytä/ })).toBeVisible();
  await expect(page.locator('.nav .on-air')).toBeVisible();
  await page.getByRole('button', { name: /Mykistä/ }).click();
  await expect(page.getByRole('button', { name: /Poista mykistys/ })).toBeVisible();
  await shot(page, 'kuuntele', info);
  await page.getByRole('button', { name: /Pysäytä/ }).click();
  await expect(page.getByRole('button', { name: /Käynnistä ääni/ })).toBeVisible();
});

test('Kuuntele: klikkitaajuuden raja näytetään', async ({ authedPage: page, api }) => {
  await api.put('/api/settings', { aperture_g: 500, click_rate_cap_hz: 1 });
  await page.goto('/#/listen');
  await page.reload();
  await expect(page.getByText(/Rajattu 1 klikkiin\/s/)).toBeVisible();
});

test('Päiväkirja: lisäys, snapshot, muokkaus, suodatus, tilastot ja poisto', async ({ authedPage: page }, info) => {
  await page.goto('/#/diary');
  await expect(page.getByText('Ei vielä havaintoja.')).toBeVisible();
  await page.getByRole('button', { name: '+ Lisää havainto' }).click();
  await expect(page.getByRole('heading', { name: 'Lisää havainto' })).toBeVisible();
  // Oletuksena nykyhetki ja aktiivinen sijainti
  await expect(page.getByLabel('Sijainti')).toHaveValue('1');
  await page.getByRole('group', { name: 'Voimakkuus' }).getByRole('button', { name: '4' }).click();
  await page.getByRole('button', { name: 'Selkeä' }).click();
  await page.getByLabel('Muistiinpanot').fill('Koronaa zeniitissä');
  await shot(page, 'lomake', info);
  await page.getByRole('button', { name: 'Tallenna' }).click();
  await expect(page.getByText('Havainto tallennettu')).toBeVisible();
  const item = page.locator('.sighting').first();
  await expect(item).toContainText('✓ Näkyi');
  await expect(item).toContainText('4/5');
  await expect(item).toContainText('Selkeä');
  await expect(item).toContainText(/Bz −?\d/);

  // Toinen: ei näkynyt (voimakkuus piiloon)
  await page.getByRole('button', { name: '+ Lisää havainto' }).click();
  await page.getByRole('button', { name: '✕ Ei näkynyt' }).click();
  await expect(page.getByRole('group', { name: 'Voimakkuus' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tallenna' }).click();
  await expect(page.locator('.sighting')).toHaveCount(2);
  await page.getByRole('button', { name: 'Näkyi', exact: true }).click();
  await expect(page.locator('.sighting')).toHaveCount(1);
  await page.getByRole('button', { name: 'Kaikki' }).click();
  await page.reload();
  await expect(page.getByLabel('Tilastot')).toContainText('2 havaintoa · näkyi 50 %');
  await expectNoHorizontalScroll(page);
  await shot(page, 'paivakirja', info);

  // Muokkaus: snapshot näkyy, muistiinpano muuttuu
  await page.locator('.sighting', { hasText: 'Koronaa' }).click();
  await expect(page.getByRole('heading', { name: 'Avaruussää havaintohetkellä' })).toBeVisible();
  await expect(page.locator('.kv')).toContainText('km/s');
  await page.getByLabel('Muistiinpanot').fill('Koronaa ja pulsointia');
  await page.getByRole('button', { name: 'Tallenna' }).click();
  await expect(page.locator('.sighting', { hasText: 'pulsointia' })).toContainText('✓ Näkyi');

  // Poisto vahvistuksella
  await page.locator('.sighting', { hasText: 'pulsointia' }).click();
  await page.getByRole('button', { name: 'Poista' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Poista' }).click();
  await expect(page.locator('.sighting')).toHaveCount(1);
});

test('Asetukset: kynnysarvot, sijainnit, vienti ja palautus', async ({ authedPage: page, api }, info) => {
  await page.goto('/#/settings');
  const bz = page.getByLabel('Bz-kynnys (nT)');
  await expect(bz).toHaveValue('-7');
  await bz.fill('-5,5');
  await page.getByRole('button', { name: 'Tallenna' }).click();
  await expect(page.getByText('Asetukset tallennettu')).toBeVisible();
  expect((await api.get('/api/settings')).bz_threshold).toBe(-5.5);
  await page.getByLabel('Pilvisyys enintään (%)').fill('150');
  await page.getByRole('button', { name: 'Tallenna' }).click();
  await expect(page.getByRole('alert')).toContainText('Pilvisyys enintään');

  // Sijainti: lisäys ja poisto
  await page.getByRole('button', { name: '+ Lisää sijainti' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nimi').fill('Rokua');
  await dlg.getByLabel('Leveysaste').fill('64,56');
  await dlg.getByLabel('Pituusaste').fill('26,51');
  await dlg.getByRole('button', { name: 'Tallenna' }).click();
  await expect(page.locator('.loc-item', { hasText: 'Rokua' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Poista: Oulu' })).toHaveCount(0); // aktiivista ei voi poistaa
  await shot(page, 'asetukset', info);

  // Vienti
  await api.post('/api/sightings', { observed_at: new Date().toISOString(), seen: true, intensity: 2 });
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Varmuuskopio \(JSON\)/ }).click()]);
  expect(json.suggestedFilename()).toMatch(/^revontulet-varmuuskopio-\d{4}-\d{2}-\d{2}\.json$/);
  const backupPath = info.outputPath('backup.json');
  await json.saveAs(backupPath);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Päiväkirja \(CSV\)/ }).click()]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);

  // Palautus: muutetaan dataa ja palautetaan tiedostosta
  await api.post('/api/sightings', { observed_at: new Date().toISOString(), seen: false, notes: 'poistuu' });
  await page.getByTestId('restore-file').setInputFiles(backupPath);
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Tämä korvaa nykyiset havainnot, sijainnit ja asetukset.');
  await expect(confirm.getByRole('button', { name: /Lataa nykyinen data ensin/ })).toBeVisible();
  await confirm.getByRole('button', { name: 'Korvaa ja palauta' }).click();
  await expect(page.getByText('Palautettu: 1 havaintoa, 2 sijaintia')).toBeVisible();
  expect((await api.get('/api/sightings')).map(s => s.notes)).not.toContain('poistuu');

  // Virheellinen tiedosto hylätään
  const badPath = info.outputPath('bad.json');
  fs.writeFileSync(badPath, JSON.stringify({ format_version: 99 }));
  await page.getByTestId('restore-file').setInputFiles(badPath);
  await page.getByRole('dialog').getByRole('button', { name: 'Korvaa ja palauta' }).click();
  await expect(page.getByRole('alert')).toContainText('nykyiset tiedot säilyivät');
  expect((await api.get('/api/sightings')).length).toBe(1);

  // Oletusten palautus
  await page.getByRole('button', { name: 'Palauta oletukset' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Palauta' }).click();
  await expect(bz).toHaveValue('-7');
});

test('Joulupukki-välilehti: tilat Suomen ajassa, linkit, navigaatio ja kytkin Asetuksissa', async ({ authedPage: page, api }, info) => {
  const card = page.getByTestId('santa-card');
  const nav = page.getByRole('navigation', { name: 'Päävalikko' });
  const santaTab = nav.getByRole('link', { name: /Joulupukki|Pukki/ });
  const at = async iso => {
    await page.clock.setFixedTime(new Date(iso));
    await page.goto('/#/joulupukki');
    await page.reload();
    await expect(card).toBeVisible();
  };

  // Nyt-näkymässä ei ole Joulupukkiin liittyvää
  await page.goto('/#/');
  await expect(page.locator('.assess')).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(page.locator('.container')).not.toContainText(/joulu|pukki/i);

  // Alanavigaatio: kuusi valintaa oikeassa järjestyksessä, Joulupukki vie omalle sivulle
  const labels = ['Nyt', 'Kartta', 'Kuuntele', 'Päiväkirja', 'Joulupukki', 'Asetukset'];
  await expect(nav.getByRole('link')).toHaveCount(6);
  for (const [i, l] of labels.entries()) await expect(nav.getByRole('link').nth(i)).toHaveAccessibleName(l);
  await santaTab.click();
  await expect(page).toHaveURL(/#\/joulupukki$/);
  await expect(santaTab).toHaveAttribute('aria-current', 'page');
  await expect(card).toBeVisible();

  // 23.12. klo 23.30 Suomen aikaa = 30 min jouluaattoon
  await at('2026-12-23T21:30:00Z');
  await expect(card.getByRole('heading')).toHaveText('Joulupukki');
  await expect(card).toContainText('Alle tunti jouluaattoon');
  await at('2026-12-15T12:00:00+02:00');
  await expect(card).toContainText('8 päivää 12 tuntia jouluaattoon');
  const fr = card.getByRole('link', { name: /Flightradar24/ });
  await expect(fr).toHaveAttribute('href', 'https://www.flightradar24.com');
  await expect(fr).not.toHaveAttribute('target', /.*/);
  await expect(fr).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(card.getByRole('link', { name: /NORAD/ })).toHaveAttribute('href', 'https://www.noradsanta.org');
  await expect(card.getByRole('link', { name: /Google/ })).toHaveAttribute('href', 'https://santatracker.google.com');
  await expect(card).toContainText('Hae tunnuksella SANTA1, HOHOHO tai R3DNO53.');
  await expect(card).toContainText('Viime vuonna seuranta alkoi 23.12. klo 21.00. Viime vuoden tieto, tarkista palvelusta.');
  await expectNoHorizontalScroll(page);
  await shot(page, 'joulupukki', info);

  // Linkit avautuvat samaan välilehteen, takaisin palaa Joulupukki-sivulle.
  // Ulkoiset palvelut korvataan testissä tyhjällä sivulla (ei oikeaa verkkoliikennettä).
  for (const [name, host] of [
    [/Flightradar24/, 'www.flightradar24.com'], [/NORAD/, 'www.noradsanta.org'], [/Google/, 'santatracker.google.com'],
  ]) {
    await page.route(`https://${host}/**`, r => r.fulfill({ contentType: 'text/html', body: `<h1>${host}</h1>` }));
    const link = card.getByRole('link', { name });
    await expect(link).not.toHaveAttribute('target', /.*/);
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const pagesBefore = page.context().pages().length;
    await link.click();
    await expect(page).toHaveURL(new RegExp(`^https://${host.replaceAll('.', '\\.')}/`));
    expect(page.context().pages().length, 'uutta välilehteä ei saa aueta').toBe(pagesBefore);
    await page.goBack();
    await expect(page).toHaveURL(/#\/joulupukki$/);
    await expect(card).toBeVisible();
  }

  // 24.12. klo 00.00 Suomen aikaa (UTC 23.12. klo 22) alkaen aatto: Katsomisarvion tila ja syy
  await page.clock.setFixedTime(new Date('2026-12-23T22:00:00Z'));
  await page.goto('/#/');
  await page.reload();
  const reason = await page.locator('.assess .reason').textContent();
  await at('2026-12-23T22:00:00Z');
  await expect(card.getByRole('heading')).toHaveText('Joulupukki on liikkeellä');
  await expect(card).toContainText('Taivas tänään: Rauhallista. ');
  await expect(card).toContainText(reason);
  await at('2026-12-25T08:00:00+02:00');
  await expect(card.getByRole('heading')).toHaveText('Hyvää joulua');
  await at('2026-12-26T23:59:00+02:00');
  await expect(card.getByRole('heading')).toHaveText('Hyvää joulua');
  await at('2026-12-27T00:00:00+02:00');
  await expect(card.getByRole('heading')).toHaveText('Joulu meni jo');
  await expect(card).toContainText('Välilehden voi piilottaa Asetuksista.');

  // Kytkin Asetuksissa piilottaa välilehden heti, suora osoite ohjaa Nyt-näkymään
  await page.goto('/#/settings');
  const sw = page.getByRole('switch', { name: /Joulupukki-välilehti/ });
  await expect(sw).toBeChecked();
  await sw.click();
  await expect(sw).not.toBeChecked();
  await expect.poll(async () => (await api.get('/api/settings')).santa_card_enabled).toBe(false);
  await expect(santaTab).toHaveCount(0);
  await expect(nav.getByRole('link')).toHaveCount(5);
  await page.goto('/#/joulupukki');
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.assess')).toBeVisible();
  await expect(card).toHaveCount(0);
  // Myös uudelleenlatauksen jälkeen
  await page.goto('/#/joulupukki');
  await page.reload();
  await expect(page).toHaveURL(/#\/$/);
  await expect(nav.getByRole('link')).toHaveCount(5);

  // Oletusten palautus tuo välilehden takaisin
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Palauta oletukset' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Palauta' }).click();
  await expect(sw).toBeChecked();
  await expect(santaTab).toBeVisible();
});

test('alanavigaatio mahtuu kapealle näytölle viidellä ja kuudella valinnalla', async ({ authedPage: page, api }, info) => {
  const nav = page.getByRole('navigation', { name: 'Päävalikko' });
  // Mikään valinta ei leviä yli eikä teksti katkea
  const fits = () => page.evaluate(() => {
    const n = document.querySelector('.nav');
    const bad = [...n.querySelectorAll('.label')].filter(l => l.scrollWidth > l.clientWidth + 1).map(l => l.textContent);
    return { overflow: n.scrollWidth > n.clientWidth, bad };
  });
  for (const width of [320, 360, 412]) {
    await page.setViewportSize({ width, height: 740 });
    for (const on of [true, false]) {
      await api.put('/api/settings', { santa_card_enabled: on });
      await page.goto('/#/');
      await page.reload();
      await expect(nav.getByRole('link')).toHaveCount(on ? 6 : 5);
      expect(await fits(), `leveys ${width}, Joulupukki ${on}`).toEqual({ overflow: false, bad: [] });
      await expectNoHorizontalScroll(page);
    }
  }
  await api.put('/api/settings', { santa_card_enabled: true });
  await page.reload();
  await shot(page, 'alanavi-320', info);

  // Muu navigaatio toimii kuten ennen
  for (const [name, url, heading] of [
    ['Kartta', /#\/map$/, null], ['Kuuntele', /#\/listen$/, null], ['Päiväkirja', /#\/diary$/, null],
    ['Asetukset', /#\/settings$/, null], ['Nyt', /#\/$/, 'Revontulet'],
  ]) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    if (heading) await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  }
});
