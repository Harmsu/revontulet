// Asetukset: sijainnit, kynnysarvot, Nyt-näkymän kortit, vienti ja palautus, lähteet, uloskirjautuminen
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { num } from '../format.js';
import Modal, { ConfirmModal } from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';

// Samat välit kuin palvelimella (backend/src/data.js)
const FIELDS = [
  { key: 'bz_threshold', label: 'Bz-kynnys', unit: 'nT', step: 0.5, min: -50, max: 0, help: 'Bz etelään vähintään tämän verran' },
  { key: 'sustained_minutes', label: 'Bz:n kesto', unit: 'min', step: 1, min: 1, max: 120, help: 'Kuinka kauan Bz:n pitää pysyä kynnyksen alla' },
  { key: 'speed_threshold', label: 'Nopeuskynnys', unit: 'km/s', step: 10, min: 200, max: 1500 },
  { key: 'dx_warn', label: 'ΔX: lahti', unit: 'nT', step: 10, min: -2000, max: 0, help: 'Keltainen merkintä ja katsomisarvion laukaisu' },
  { key: 'dx_alert', label: 'ΔX: voimakas lahti', unit: 'nT', step: 10, min: -2000, max: 0, help: 'Punainen merkintä' },
  { key: 'baseline_hours', label: 'ΔX:n perustaso', unit: 'h', step: 1, min: 1, max: 23, help: 'Hp:n mediaanin ikkuna' },
  { key: 'cloud_max_pct', label: 'Pilvisyys enintään', unit: '%', step: 5, min: 0, max: 100 },
  { key: 'sun_max_elevation', label: 'Aurinko enintään', unit: '°', step: 1, min: -18, max: 0, help: '−12° = merenkulullinen hämärä' },
  { key: 'aperture_g', label: 'Geiger: aukko G', unit: '', step: 0.1, min: 0.01, max: 999.99 },
  { key: 'click_rate_cap_hz', label: 'Geiger: klikkien yläraja', unit: 'Hz', step: 1, min: 1, max: 200 },
];

const toInput = v => (v === null || v === undefined ? '' : String(v).replace('.', ','));

function LocationModal({ loc, onSave, onClose }) {
  const [f, setF] = useState({ name: loc?.name ?? '', lat: toInput(loc?.lat), lon: toInput(loc?.lon) });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function locate() {
    if (!navigator.geolocation) return setError('Selain ei tue paikannusta');
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      p => {
        setF(x => ({ ...x, lat: toInput(p.coords.latitude.toFixed(5)), lon: toInput(p.coords.longitude.toFixed(5)) }));
        setBusy(false);
      },
      () => { setError('Sijaintia ei saatu'); setBusy(false); },
      { enableHighAccuracy: false, timeout: 15000 }
    );
  }
  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      await onSave(f);
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <Modal title={loc ? 'Muokkaa sijaintia' : 'Uusi sijainti'} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field"><span>Nimi</span>
          <input value={f.name} maxLength={60} onChange={e => setF({ ...f, name: e.target.value })} required />
        </label>
        <div className="row">
          <label className="field grow"><span>Leveysaste</span>
            <input inputMode="decimal" value={f.lat} onChange={e => setF({ ...f, lat: e.target.value })} placeholder="65,01236" required />
          </label>
          <label className="field grow"><span>Pituusaste</span>
            <input inputMode="decimal" value={f.lon} onChange={e => setF({ ...f, lon: e.target.value })} placeholder="25,46816" required />
          </label>
        </div>
        <button type="button" className="btn-quiet" onClick={locate} disabled={busy}>⌖ Käytä puhelimen sijaintia</button>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn-quiet" onClick={onClose}>Peruuta</button>
          <button className="btn-primary">Tallenna</button>
        </div>
      </form>
    </Modal>
  );
}

function Locations({ locations, onChanged }) {
  const toast = useToast();
  const [editing, setEditing] = useState(null); // null | 'new' | sijainti
  const [deleting, setDeleting] = useState(null);
  async function save(f) {
    if (editing === 'new') await api.createLocation(f);
    else await api.updateLocation(editing.id, f);
    setEditing(null);
    onChanged();
  }
  async function run(fn, msg) {
    try {
      await fn();
      if (msg) toast(msg);
      onChanged();
    } catch (e) {
      toast(e.message);
    }
  }
  return (
    <section className="card">
      <div className="card-head"><h2>Sijainnit</h2></div>
      {locations.map(l => (
        <div key={l.id} className="loc-item">
          <div className="grow">
            <div><strong>{l.name}</strong>{l.is_active && <span className="badge ok" style={{ marginLeft: 6 }}>✓ aktiivinen</span>}</div>
            <div className="tiny muted num">{num(l.lat, 4)}, {num(l.lon, 4)}</div>
          </div>
          {!l.is_active && <button className="btn-quiet" onClick={() => run(() => api.activateLocation(l.id), `${l.name} on nyt aktiivinen`)}>Valitse</button>}
          <button className="btn-quiet" aria-label={`Muokkaa: ${l.name}`} onClick={() => setEditing(l)}>✎</button>
          {!l.is_active && <button className="btn-quiet" aria-label={`Poista: ${l.name}`} onClick={() => setDeleting(l)}>✕</button>}
        </div>
      ))}
      <button className="btn-secondary btn-block" style={{ marginTop: 10 }} onClick={() => setEditing('new')}>+ Lisää sijainti</button>
      {editing && <LocationModal loc={editing === 'new' ? null : editing} onSave={save} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmModal title={`Poistetaanko ${deleting.name}?`}
          text="Havainnot säilyttävät sijainnin nimen ja koordinaatit."
          onClose={() => setDeleting(null)}
          onConfirm={() => { const l = deleting; setDeleting(null); run(() => api.deleteLocation(l.id), 'Sijainti poistettu'); }} />
      )}
    </section>
  );
}

function Thresholds({ onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const load = s => setForm(Object.fromEntries(FIELDS.map(f => [f.key, toInput(s[f.key])])));
  useEffect(() => { api.settings().then(load).catch(e => setError(e.message)); }, []);
  if (!form) return <section className="card"><h2>Kynnysarvot</h2>{error ? <p className="error">{error}</p> : <p className="muted">Ladataan…</p>}</section>;

  async function save(e) {
    e.preventDefault();
    setError('');
    try {
      load(await api.updateSettings(form));
      toast('Asetukset tallennettu');
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }
  async function reset() {
    setConfirmReset(false);
    try {
      load(await api.resetSettings());
      toast('Oletukset palautettu');
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <section className="card">
      <div className="card-head"><h2>Kynnysarvot</h2></div>
      <form onSubmit={save}>
        <div className="settings-grid">
          {FIELDS.map(f => (
            <label key={f.key} className="field"><span>{f.label}{f.unit && ` (${f.unit})`}</span>
              <input inputMode="decimal" value={form[f.key]} onChange={e => setForm({ ...form, [f.key]: e.target.value })} />
              {f.help && <small className="help">{f.help}</small>}
            </label>
          ))}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn-quiet" onClick={() => setConfirmReset(true)}>Palauta oletukset</button>
          <button className="btn-primary">Tallenna</button>
        </div>
      </form>
      {confirmReset && (
        <ConfirmModal title="Palautetaanko oletukset?" text="Kaikki kynnysarvot ja Geiger-asetukset palautuvat oletuksiin, ja Joulupukki-välilehti tulee näkyviin."
          confirmLabel="Palauta" danger={false} onConfirm={reset} onClose={() => setConfirmReset(false)} />
      )}
    </section>
  );
}

// Valinnaiset välilehdet. Tallentuu heti kytkimestä.
function NowCards({ onSaved }) {
  const toast = useToast();
  const [on, setOn] = useState(null);
  useEffect(() => { api.settings().then(s => setOn(s.santa_card_enabled)).catch(e => toast(e.message)); }, []);
  async function toggle(e) {
    const value = e.target.checked;
    setOn(value);
    try {
      setOn((await api.updateSettings({ santa_card_enabled: value })).santa_card_enabled);
      onSaved();
    } catch (err) {
      setOn(!value);
      toast(err.message);
    }
  }
  return (
    <section className="card">
      <div className="card-head"><h2>Välilehdet</h2></div>
      <label className="switch">
        <span className="grow">
          <strong>Joulupukki-välilehti</strong>
          <small className="help">Lähtölaskenta jouluaattoon ja Pukin seurantapalvelut</small>
        </span>
        <input type="checkbox" role="switch" checked={!!on} disabled={on === null} onChange={toggle} />
      </label>
    </section>
  );
}

function Backup({ onRestored }) {
  const toast = useToast();
  const fileRef = useRef(null);
  const [pending, setPending] = useState(null); // { name, data }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function dl(fn) {
    try {
      toast(`Ladattu: ${await fn()}`);
    } catch (e) {
      toast(e.message);
    }
  }
  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      setPending({ name: file.name, data: JSON.parse(await file.text()) });
    } catch {
      setError('Tiedosto ei ole kelvollista JSONia');
    }
  }
  async function restore() {
    setBusy(true);
    try {
      const r = await api.restore(pending.data);
      setPending(null);
      toast(`Palautettu: ${r.sightings} havaintoa, ${r.locations} sijaintia`);
      onRestored();
    } catch (e) {
      setPending(null);
      setError(`Palautus epäonnistui, nykyiset tiedot säilyivät ennallaan. ${e.message}`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <div className="card-head"><h2>Vienti ja varmuuskopio</h2></div>
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn-secondary grow" onClick={() => dl(api.downloadBackup)}>⬇ Varmuuskopio (JSON)</button>
        <button className="btn-secondary grow" onClick={() => dl(api.downloadCsv)}>⬇ Päiväkirja (CSV)</button>
      </div>
      <p className="tiny muted">JSON sisältää havainnot avaruussäätietoineen, sijainnit ja asetukset. CSV aukeaa taulukko-ohjelmassa.</p>
      <button className="btn-quiet" onClick={() => fileRef.current?.click()}>⟲ Palauta varmuuskopiosta…</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={pick} data-testid="restore-file" />
      {error && <p className="error" role="alert">{error}</p>}
      {pending && (
        <Modal title="Palautetaanko varmuuskopio?" onClose={() => !busy && setPending(null)}>
          <p><strong>Tämä korvaa nykyiset havainnot, sijainnit ja asetukset.</strong></p>
          <p className="small muted">Tiedosto: {pending.name}
            {Array.isArray(pending.data?.sightings) && ` · ${pending.data.sightings.length} havaintoa`}</p>
          <button className="btn-secondary btn-block" onClick={() => dl(api.downloadBackup)}>⬇ Lataa nykyinen data ensin</button>
          <div className="actions">
            <button className="btn-quiet" onClick={() => setPending(null)} disabled={busy}>Peruuta</button>
            <button className="btn-danger" onClick={restore} disabled={busy}>{busy ? 'Palautetaan…' : 'Korvaa ja palauta'}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

export default function Settings({ onLogout, locations, onLocationsChanged, onSettingsChanged }) {
  const [thresholdsKey, setThresholdsKey] = useState(0);
  const [cardsKey, setCardsKey] = useState(0); // oletusten palautus ja varmuuskopio muuttavat myös kytkintä
  return (
    <div className="container">
      <h1>Asetukset</h1>
      <Locations locations={locations} onChanged={onLocationsChanged} />
      <Thresholds key={thresholdsKey} onSaved={() => { onSettingsChanged(); setCardsKey(k => k + 1); }} />
      <NowCards key={`cards${cardsKey}`} onSaved={onSettingsChanged} />
      <Backup onRestored={() => { onLocationsChanged(); onSettingsChanged(); setThresholdsKey(k => k + 1); setCardsKey(k => k + 1); }} />
      <section className="card">
        <h2>Lähteet</h2>
        <ul className="sources small">
          <li>Avaruussää ja OVATION-malli: <a href="https://www.swpc.noaa.gov/" target="_blank" rel="noreferrer">NOAA Space Weather Prediction Center</a></li>
          <li>Pilvisyys: <a href="https://www.ilmatieteenlaitos.fi/avoin-data" target="_blank" rel="noreferrer">Ilmatieteen laitos, avoin data</a> (CC BY 4.0)</li>
          <li>Taustakartta: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> -tekijät</li>
        </ul>
        <p className="tiny muted">Sovellus näyttää mittauksia ja omia kynnysarvojasi, ei omaa ennustetta.
          Ainoa ennustetuote on NOAA:n OVATION-malli Kartta-näkymässä.</p>
      </section>
      <button className="btn-danger btn-block" onClick={onLogout}>Kirjaudu ulos</button>
    </div>
  );
}
