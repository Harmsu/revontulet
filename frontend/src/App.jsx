import { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken, clearToken } from './api.js';
import { useRoute } from './router.js';
import { usePolling } from './hooks.js';
import { geiger, clickRate } from './geiger.js';
import { ToastProvider } from './components/Toast.jsx';
import Now from './views/Now.jsx';
import Minutes from './views/Minutes.jsx';
import MapView from './views/MapView.jsx';
import Listen from './views/Listen.jsx';
import Diary from './views/Diary.jsx';
import SightingForm from './views/SightingForm.jsx';
import Settings from './views/Settings.jsx';
import Santa from './views/Santa.jsx';

const POLL_MS = 30000;

function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { token } = await api.login(username, password);
      setToken(token);
      onLogin();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <h1>Harmsun Revontulet</h1>
      <div className="card">
        <label className="field"><span>Käyttäjätunnus</span>
          <input placeholder="Käyttäjätunnus" autoComplete="username" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} />
        </label>
        <label className="field"><span>Salasana</span>
          <input type="password" placeholder="Salasana" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn-primary btn-block" disabled={busy}>Kirjaudu</button>
      </div>
    </form>
  );
}

function Nav({ section, listening, santa }) {
  const items = [
    { href: '#/', id: 'now', ico: '✦', label: 'Nyt' },
    { href: '#/map', id: 'map', ico: '◎', label: 'Kartta' },
    { href: '#/listen', id: 'listen', ico: '♪', label: 'Kuuntele' },
    { href: '#/diary', id: 'diary', ico: '✎', label: 'Päiväkirja' },
    santa && { href: '#/joulupukki', id: 'santa', ico: '★', label: 'Joulupukki', short: 'Pukki' },
    { href: '#/settings', id: 'settings', ico: '⚙', label: 'Asetukset' },
  ].filter(Boolean);
  return (
    <nav className={`nav${items.length > 5 ? ' nav-6' : ''}`} aria-label="Päävalikko">
      {items.map(i => (
        <a key={i.id} href={i.href} aria-label={i.short ? i.label : undefined} aria-current={section === i.id ? 'page' : undefined}>
          <span className="ico" aria-hidden="true">{i.ico}</span>
          <span className="label">{i.short
            ? <><span className="long">{i.label}</span><span className="short" aria-hidden="true">{i.short}</span></>
            : i.label}{i.id === 'listen' && listening && <span className="on-air" title="Ääni päällä"> ●</span>}</span>
        </a>
      ))}
    </nav>
  );
}

function useGeigerState() {
  const [, force] = useState(0);
  useEffect(() => geiger.subscribe(ev => { if (ev === 'state') force(n => n + 1); }), []);
  return { running: geiger.running, muted: geiger.muted };
}

function Main({ onLogout }) {
  const route = useRoute();
  const [a, b] = route;
  const audio = useGeigerState();
  const [locations, setLocations] = useState([]);
  const [locVersion, setLocVersion] = useState(0);

  // Joulupukki-välilehden kytkin; null = ei vielä tiedossa
  const [santaOn, setSantaOn] = useState(null);
  const reloadSanta = useCallback(() => api.settings().then(s => setSantaOn(!!s.santa_card_enabled)).catch(() => {}), []);
  useEffect(() => { reloadSanta(); }, [reloadSanta]);

  const reloadLocations = useCallback(() => api.locations().then(setLocations).catch(() => {}), []);
  useEffect(() => { reloadLocations(); }, [reloadLocations, locVersion]);

  // /api/now haetaan, kun sitä käyttävä näkymä on auki tai ääni soi
  const needsNow = !a || a === 'minutes' || a === 'listen' || a === 'joulupukki' || audio.running;
  const now = usePolling(api.now, POLL_MS, { enabled: needsNow, key: `now${locVersion}` });

  // Pidä kytkin ajan tasalla myös /api/now-vastauksesta
  useEffect(() => {
    const v = now.data?.settings?.santa_card_enabled;
    if (v !== undefined) setSantaOn(!!v);
  }, [now.data]);

  // Suljettu välilehti: suora osoite ohjaa Nyt-näkymään
  useEffect(() => {
    if (a === 'joulupukki' && santaOn === false) window.location.replace('#/');
  }, [a, santaOn]);

  // Geigerin taajuus seuraa uusinta protonivuota ja aukkoa
  useEffect(() => {
    const s = now.data?.settings;
    if (!s) return;
    geiger.setRate(clickRate(now.data.protons?.flux_10mev_pfu ?? null, s.aperture_g, s.click_rate_cap_hz).lambda);
  }, [now.data]);

  const activate = useCallback(async id => {
    await api.activateLocation(id);
    setLocVersion(v => v + 1);
  }, []);
  const locProps = { locations, onActivate: activate, locVersion };

  let view;
  let section = 'now';
  if (a === 'minutes') view = <Minutes now={now} />;
  else if (a === 'map') { view = <MapView {...locProps} />; section = 'map'; }
  else if (a === 'listen') { view = <Listen now={now} audio={audio} />; section = 'listen'; }
  else if (a === 'diary' && b === 'new') { view = <SightingForm key="new" locations={locations} />; section = 'diary'; }
  else if (a === 'diary' && b) { view = <SightingForm key={b} id={b} locations={locations} />; section = 'diary'; }
  else if (a === 'diary') { view = <Diary />; section = 'diary'; }
  else if (a === 'joulupukki' && santaOn) { view = <Santa now={now} />; section = 'santa'; }
  else if (a === 'joulupukki') view = null;
  else if (a === 'settings') {
    const onSettingsChanged = () => { now.reload(); reloadSanta(); };
    view = <Settings onLogout={onLogout} locations={locations} onLocationsChanged={() => setLocVersion(v => v + 1)} onSettingsChanged={onSettingsChanged} />;
    section = 'settings';
  } else view = <Now now={now} {...locProps} />;

  return (
    <div className="app">
      {view}
      <Nav section={section} listening={audio.running} santa={!!santaOn} />
    </div>
  );
}

function Sky() {
  return (
    <div className="sky-glow" aria-hidden="true">
      <i className="g1" /><i className="g2" /><i className="g3" /><i className="g4" />
    </div>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(!!getToken());
  useEffect(() => {
    const onExpired = () => { geiger.stop(); setAuthed(false); };
    window.addEventListener('auth-expired', onExpired);
    return () => window.removeEventListener('auth-expired', onExpired);
  }, []);
  const logout = () => { geiger.stop(); clearToken(); setAuthed(false); };
  return (
    <ToastProvider>
      <Sky />
      {authed ? <Main onLogout={logout} /> : <Login onLogin={() => setAuthed(true)} />}
    </ToastProvider>
  );
}
