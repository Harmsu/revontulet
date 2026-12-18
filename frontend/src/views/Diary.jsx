// Päiväkirja: tilastokortti, suodatus ja lista uusin ensin
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { num, dateTime, SKY_LABELS, DASH } from '../format.js';
import { go } from '../router.js';

const FILTERS = [
  { id: 'all', label: 'Kaikki', seen: undefined },
  { id: 'seen', label: 'Näkyi', seen: true },
  { id: 'not', label: 'Ei näkynyt', seen: false },
];

function Stats({ st }) {
  if (!st || !st.total) return null;
  const pct = Math.round(st.seen_share * 100);
  const med = (v, n, digits, unit) => (v === null ? DASH : `${num(v, digits)} ${unit}`) + (n ? ` (n=${n})` : '');
  return (
    <section className="card" aria-label="Tilastot">
      <div className="card-head">
        <h2>Yhteenveto</h2>
        <span className="small muted">{st.total} havaintoa · näkyi {pct} %</span>
      </div>
      <div className="stats-grid" role="table" aria-label="Mediaanit">
        <div className="h" role="columnheader">Mediaani</div>
        <div className="h" role="columnheader">Näkyi ({st.seen.count})</div>
        <div className="h" role="columnheader">Ei näkynyt ({st.not_seen.count})</div>
        <div className="h" role="rowheader">Bz</div>
        <div role="cell">{med(st.seen.median_bz, st.seen.n_bz, 1, 'nT')}</div>
        <div role="cell">{med(st.not_seen.median_bz, st.not_seen.n_bz, 1, 'nT')}</div>
        <div className="h" role="rowheader">Nopeus</div>
        <div role="cell">{med(st.seen.median_speed, st.seen.n_speed, 0, 'km/s')}</div>
        <div role="cell">{med(st.not_seen.median_speed, st.not_seen.n_speed, 0, 'km/s')}</div>
      </div>
      <p className="tiny muted" style={{ margin: '6px 0 0' }}>Mediaanit lasketaan havainnoista, joihin tallentui avaruussään tieto.</p>
    </section>
  );
}

function Item({ s }) {
  const snap = s.space_snapshot;
  const facts = snap ? [
    snap.bz_nt !== null && `Bz ${num(snap.bz_nt, 1)} nT`,
    snap.speed_kms !== null && `${num(snap.speed_kms)} km/s`,
    snap.kp !== null && `Kp ${num(snap.kp, 1)}`,
  ].filter(Boolean) : [];
  return (
    <button className="sighting" onClick={() => go(`/diary/${s.id}`)}>
      <div className="row spread">
        <span className="when">{dateTime(s.observed_at)}</span>
        {s.seen
          ? <span className="badge ok">✓ Näkyi</span>
          : <span className="badge">✕ Ei näkynyt</span>}
      </div>
      <div className="meta">
        {s.location_name}
        {s.seen && s.intensity && <> · <span className="dots" aria-hidden="true">{'●'.repeat(s.intensity)}{'○'.repeat(5 - s.intensity)}</span> {s.intensity}/5</>}
        {s.sky && ` · ${SKY_LABELS[s.sky]}`}
      </div>
      {facts.length > 0 && <div className="meta">{facts.join(' · ')}</div>}
      {s.notes && <div className="notes">{s.notes.length > 140 ? `${s.notes.slice(0, 140)}…` : s.notes}</div>}
    </button>
  );
}

export default function Diary() {
  const [filter, setFilter] = useState('all');
  const [list, setList] = useState(null);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const f = FILTERS.find(x => x.id === filter);
    api.sightings(f.seen).then(setList).catch(e => setError(e.message));
  }, [filter]);
  useEffect(() => { api.sightingStats().then(setStats).catch(() => {}); }, []);

  return (
    <div className="container">
      <h1>Päiväkirja</h1>
      <Stats st={stats} />
      <div className="segmented" role="group" aria-label="Suodatus" style={{ marginBottom: 12 }}>
        {FILTERS.map(f => (
          <button key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {list && list.length === 0 && (
        <div className="empty">
          <p>{filter === 'all' ? 'Ei vielä havaintoja.' : 'Ei havaintoja tällä suodatuksella.'}</p>
          <p className="small">Kirjaa havainto, kun palaat ulkoa. Myös "ei näkynyt" on hyödyllinen tieto.</p>
        </div>
      )}
      {list?.map(s => <Item key={s.id} s={s} />)}
      <button className="btn-primary fab" onClick={() => go('/diary/new')}>+ Lisää havainto</button>
    </div>
  );
}
