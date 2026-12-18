// Havainnon lisäys ja muokkaus. Avaruussään snapshot tallentuu palvelimella lisättäessä.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { go } from '../router.js';
import { num, flux, dateTime, toLocalInput, fromLocalInput, SKY_LABELS } from '../format.js';
import { ConfirmModal } from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';

function Snapshot({ s }) {
  const snap = s.space_snapshot;
  if (!snap && s.cloud_forecast_pct === null) {
    return <p className="small muted">Avaruussään tietoja ei tallentunut (havainto yli vuorokauden vanha tallennettaessa).</p>;
  }
  const items = [
    ['Nopeus', snap && `${num(snap.speed_kms)} km/s`],
    ['Bz', snap && `${num(snap.bz_nt, 1)} nT`],
    ['Protonit ≥10 MeV', snap && `${flux(snap.proton_flux_10mev_pfu)} pfu`],
    ['ΔX', snap && `${num(snap.delta_x_nt, 1)} nT`],
    ['dX/dt', snap && `${num(snap.dxdt_nt_per_min, 1)} nT/min`],
    ['Kp', snap && num(snap.kp, 2)],
    ['Pilvisyysennuste', s.cloud_forecast_pct === null ? '–' : `${num(s.cloud_forecast_pct)} %`],
  ];
  return (
    <>
      <dl className="kv">
        {items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v ?? '–'}</dd></div>)}
      </dl>
      {snap?.source_time && <p className="tiny muted">Mittaushetki {dateTime(snap.source_time)} (NOAA)</p>}
    </>
  );
}

export default function SightingForm({ id, locations }) {
  const toast = useToast();
  const editing = !!id;
  const [orig, setOrig] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!editing) {
      setForm({ observed: toLocalInput(), location_id: '', seen: true, intensity: null, sky: null, notes: '' });
      return;
    }
    api.sighting(id).then(s => {
      setOrig(s);
      setForm({
        observed: toLocalInput(s.observed_at), location_id: s.location_id ?? '', seen: s.seen,
        intensity: s.intensity, sky: s.sky, notes: s.notes ?? '',
      });
    }).catch(e => setError(e.message));
  }, [id, editing]);

  // Uudelle havainnolle oletuksena aktiivinen sijainti
  useEffect(() => {
    if (editing || !form || form.location_id !== '') return;
    const active = locations.find(l => l.is_active);
    if (active) setForm(f => ({ ...f, location_id: active.id }));
  }, [locations, editing, form]);

  if (!form) return <div className="container">{error ? <p className="error">{error}</p> : <p className="empty">Ladataan…</p>}</div>;
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function save(e) {
    e.preventDefault();
    setError('');
    if (!form.observed) return setError('Anna havaintoaika');
    setBusy(true);
    const body = {
      observed_at: fromLocalInput(form.observed),
      seen: form.seen,
      intensity: form.seen ? form.intensity : null,
      sky: form.sky,
      notes: form.notes,
    };
    if (form.location_id !== '') body.location_id = Number(form.location_id);
    try {
      if (editing) await api.updateSighting(id, body);
      else await api.createSighting(body);
      toast(editing ? 'Havainto päivitetty' : 'Havainto tallennettu');
      go('/diary');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function remove() {
    try {
      await api.deleteSighting(id);
      toast('Havainto poistettu');
      go('/diary');
    } catch (err) {
      setConfirmDelete(false);
      setError(err.message);
    }
  }

  // Poistettu sijainti näkyy valinnassa havainnon tallennetulla nimellä
  const missingLoc = editing && orig && orig.location_id === null;

  return (
    <div className="container">
      <div className="topbar">
        <button className="back" onClick={() => go('/diary')}>‹ Päiväkirja</button>
      </div>
      <h1>{editing ? 'Muokkaa havaintoa' : 'Lisää havainto'}</h1>
      <form className="card" onSubmit={save}>
        <div className="field">
          <span className="field-label">Näkyikö revontulia?</span>
          <div className="choice" role="group" aria-label="Näkyikö revontulia">
            <button type="button" aria-pressed={form.seen} onClick={() => set('seen', true)}>✓ Näkyi</button>
            <button type="button" className="no" aria-pressed={!form.seen} onClick={() => set('seen', false)}>✕ Ei näkynyt</button>
          </div>
        </div>

        {form.seen && (
          <div className="field" style={{ marginTop: 14 }}>
            <span className="field-label">Voimakkuus (1 = himmeä, 5 = koko taivas)</span>
            <div className="choice intensity" role="group" aria-label="Voimakkuus">
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" aria-pressed={form.intensity === n}
                  onClick={() => set('intensity', form.intensity === n ? null : n)}>{n}</button>
              ))}
            </div>
          </div>
        )}

        <div className="field" style={{ marginTop: 14 }}>
          <span className="field-label">Taivas</span>
          <div className="choice" role="group" aria-label="Taivas">
            {Object.entries(SKY_LABELS).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={form.sky === k} onClick={() => set('sky', form.sky === k ? null : k)}>{label}</button>
            ))}
          </div>
        </div>

        <label className="field" style={{ marginTop: 14 }}><span>Havaintoaika</span>
          <input type="datetime-local" value={form.observed} onChange={e => set('observed', e.target.value)} required />
        </label>

        <label className="field"><span>Sijainti</span>
          <select value={form.location_id} onChange={e => set('location_id', e.target.value)}>
            {missingLoc && <option value="">{orig.location_name} (poistettu)</option>}
            {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>

        <label className="field"><span>Muistiinpanot</span>
          <textarea value={form.notes} maxLength={2000} onChange={e => set('notes', e.target.value)}
            placeholder="Esim. koronaa zeniitissä, pulsoivaa vihreää pohjoisessa" />
        </label>

        {!editing && <p className="tiny muted">Tallennettaessa havaintoon liitetään sen hetken avaruussää ja pilvisyysennuste.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          {editing && <button type="button" className="btn-danger" onClick={() => setConfirmDelete(true)}>Poista</button>}
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Tallennetaan…' : 'Tallenna'}</button>
        </div>
      </form>

      {editing && orig && (
        <section className="card">
          <h2>Avaruussää havaintohetkellä</h2>
          <Snapshot s={orig} />
          <p className="tiny muted">Tallentui havaintoa lisättäessä. Muokkaus ei muuta näitä tietoja.</p>
        </section>
      )}

      {confirmDelete && (
        <ConfirmModal title="Poistetaanko havainto?" text={`${dateTime(orig.observed_at)}, ${orig.location_name}`}
          onConfirm={remove} onClose={() => setConfirmDelete(false)} />
      )}
    </div>
  );
}
