# Harmsun Revontulet

Henkilökohtainen revontuli-PWA: NOAA:n avaruussää (aurinkotuuli, Bz, protonivuo, Kp, GOES-magnetometri),
Ilmatieteen laitoksen pilvisyysennuste ja pimeys valitussa sijainnissa, katsomisarvio omilla kynnysarvoilla,
NOAA OVATION -soikio kartalla, Poisson-Geiger protonivuosta ja revontulipäiväkirja avaruussään snapshotilla.
Sovellus näyttää mittauksia ja kynnyksiä, ei omaa ennustetta.

| Osa | Tekniikka |
|---|---|
| Frontend | React 18 + Vite, PWA, Leaflet → Netlify (`frontend/`) |
| Backend | Node + Express (ESM) → Render (`backend/`, `render.yaml`) |
| Tietokanta | PostgreSQL UpCloudissa (migraatiot `backend/migrations/`) |
| Kirjautuminen | Yksi käyttäjä, bcrypt-hash ympäristömuuttujassa, JWT 30 vrk |
| Datalähteet | NOAA SWPC ja FMI avoin data, vain backendistä, muistivälimuisti (ei taustatyöläistä) |

## Paikallinen kehitys

```bash
cd backend && npm install
npm run dev-db                       # oma terminaali: embedded-postgres portissa 54342
cp .env.example .env                 # DATABASE_URL=postgresql://postgres:dev@localhost:54342/revontulet_dev, PGSSL=false
npm run hash-password -- "salasana"  # liitä tulos APP_PASSWORD_HASH:iin
npm run migrate && npm run dev
cd ../frontend && cp .env.example .env && npm install && npm run dev
```

Ilman verkkoa voi käyttää tallennettuja NOAA/FMI-vastauksia: `.env`:iin `SOURCE_FIXTURE_DIR=test/fixtures`.

## Testit

Ensimmäisellä kerralla `npm install` molemmissa kansioissa ja `npx playwright install chromium` frontendissä.

| Komento (juuressa) | Mitä ajaa |
|---|---|
| `npm test` | kaikki |
| `npm run test:api` | laskentasäännöt + API (Vitest + Supertest), `backend/test/` |
| `npm run test:e2e` | selaintestit (Playwright, puhelin + työpöytä), `frontend/e2e/` |

- Testikanta luodaan automaattisesti (embedded-postgres, portti 54341, kanta `revontulet_test`). Nimen on pakko päättyä `_test`.
- NOAA ja FMI tulevat aina fixtuureista (`backend/test/fixtures/`, tallennettu 15.12.2026). Aikaleimat siirretään
  nykyhetkeen, jotta data näyttää tuoreelta. Yksittäisen lähteen virheen voi simuloida `fixtureOverrides`-mapilla.
- Selaintestit tallentavat kuvakaappaukset kansioon `frontend/test-results/screens/`.

## Datalähteet (tarkistettu 15.12.2026)

| Tieto | Syöte | Huom. |
|---|---|---|
| Nopeus, Bz nyt | `products/summary/solar-wind-{speed,mag-field}.json` | uusi muoto (3/2026): taulukko, numerot |
| Bz- ja nopeussarja | `json/rtsw/rtsw_{mag,wind}_1m.json` | speksin `products/solar-wind/*-1-day.json` = 404. Useita L1-satelliitteja (SOLAR1/IMAP/ACE), käytetään `active: true` |
| Magnetometri | `json/goes/primary/magnetometers-1-day.json` | perustaso vain viimeisimmän satelliitin datasta |
| Protonit | `json/goes/primary/integral-protons-1-day.json` | 5 min välein, vanhentunut vasta yli 20 min |
| Kp | `json/planetary_k_index_1m.json`, varalla `products/noaa-planetary-k-index.json` | `kp`-kenttä "5M" = 5− |
| OVATION | `json/ovation_aurora_latest.json` | pituusaste 0–359, rajataan ±12° / ±25° sijainnista |
| Pilvisyys | FMI WFS `fmi::forecast::harmonie::surface::point::timevaluepair`, `TotalCloudCover` | `latlon` tuettu, yksikkö % |

Välimuisti: NOAA 25 s, Kp ja OVATION 5 min, pilvisyys 15 min per 0,1° pyöristetty sijainti.
Epäonnistunut haku palvelee edellistä arvoa (`stale`), ilman edellistä arvoa kenttä on `null` ja virhe listataan.

## Tekniset huomiot

- Laskentasäännöt ovat puhtaina funktioina `backend/src/space.js` (ΔX, sustained-Bz, tilat, saapumisarvio, Kp/G, pimeys, OVATION-rajaus).
  Pimeys lasketaan backendissä (suncalc 2, korkeus asteina), jotta katsomisarvio syntyy yhdessä paikassa.
- Katsomisarvio "Valmiustila" myös silloin, kun aurinkotuuli on valmiustilassa ja taivas on selkeä ja pimeä:
  syynä näytetään puuttuva ehto (esim. "aurinkotuuli on hidas").
- Havainnon snapshot: lähin datapiste (±10 min) vuorokauden syötteistä, jos havainto on alle 24 h vanha;
  pilvisyys vain alle 3 h vanhoille. Muokkaus ei muuta niitä.
- Palautus (`POST /api/backup/restore`) validoi koko tiedoston ennen muutoksia ja ajetaan yhtenä transaktiona.
- CSV: puolipiste, desimaalipilkku, UTF-8 BOM, ajat Suomen aikaa.
- Joulupukki-kortti (Nyt-näkymä, kytkin Asetuksissa, `settings.santa_card_enabled`): tila lasketaan Suomen ajassa
  nykyisen vuoden 24.12. mukaan, joten tammikuusta alkaen kortti laskee taas seuraavaan jouluaattoon. Seurantapalvelut
  ja niiden viime vuoden aloitusajat ovat tiedostossa `frontend/src/santa.js`. Päivitä ne käsin vuosittain.
  Vanhasta varmuuskopiosta puuttuva kenttä palautuu arvoon true.

## Julkaisu

- Backend: Render (`render.yaml`), ympäristömuuttujat DATABASE_URL, APP_USERNAME, APP_PASSWORD_HASH, CORS_ORIGIN.
  Migraatiot ajetaan käynnistyksessä (`npm run migrate && npm start`, koska free-planilla ei ole `preDeployCommand`ia).
  Alueen on oltava `frankfurt`, muuten UpCloudin pg_hba estää yhteyden.
- Frontend: Netlify, base directory `frontend`, `VITE_API_URL` = backendin osoite.
