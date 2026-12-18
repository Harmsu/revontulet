// Geiger-laskuri: protonivuo (≥10 MeV) aitoina Poisson-klikkeinä
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { geiger, clickRate } from '../geiger.js';
import { num, flux, age } from '../format.js';
import { useToast } from '../components/Toast.jsx';

// Aukon G askeleet (+/−)
const STEPS = [0.1, 0.2, 0.5, 1, 2, 3, 5, 10, 20, 50, 100, 200, 500];

function step(g, dir) {
  if (dir > 0) return STEPS.find(s => s > g + 1e-9) ?? g;
  return [...STEPS].reverse().find(s => s < g - 1e-9) ?? g;
}

function ClickDot() {
  const ref = useRef(null);
  useEffect(() => geiger.subscribe(ev => {
    const el = ref.current;
    if (ev !== 'click' || !el) return;
    el.classList.add('flash');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('flash')));
  }), []);
  return <div ref={ref} className="click-dot" aria-hidden="true" />;
}

export default function Listen({ now, audio }) {
  const toast = useToast();
  const d = now.data;
  const s = d?.settings;
  const [g, setG] = useState(null);
  const aperture = g ?? s?.aperture_g ?? 3;
  const J = d?.protons?.flux_10mev_pfu ?? null;
  const rate = clickRate(J, aperture, s?.click_rate_cap_hz ?? 30);

  // Paikallinen G heti ääneen, tallennus taustalla
  useEffect(() => { if (s && g !== null) geiger.setRate(rate.lambda); }, [rate.lambda, s, g]);

  async function changeG(dir) {
    const next = step(aperture, dir);
    if (next === aperture) return;
    setG(next);
    try {
      await api.updateSettings({ aperture_g: next });
      now.reload();
    } catch (e) {
      toast(e.message);
    }
  }

  async function start() {
    try {
      await geiger.start();
      geiger.setRate(rate.lambda);
    } catch (e) {
      toast(e.message);
    }
  }

  return (
    <div className="container">
      <h1>Kuuntele</h1>
      <section className="card geiger">
        <p className="small muted" style={{ margin: 0 }}>Protonivuo ≥10 MeV</p>
        <p style={{ margin: '2px 0 0', fontSize: '1.2rem', fontWeight: 700 }} className="num">
          {J === null ? 'ei dataa' : `${flux(J)} pfu`}
        </p>
        <p className="tiny muted" style={{ margin: 0 }}>
          GOES, päivitetty {age(d?.protons?.time)}{d?.protons?.stale && <span className="stale-note"> · ⚠ vanhentunut</span>}
        </p>

        <p className="rate" aria-live="polite">{rate.lambda > 0 ? num(rate.lambda, rate.lambda < 10 ? 2 : 1) : '0'} <small>klikkiä/s</small></p>
        <p className="small muted" style={{ margin: 0 }}>λ = J × G</p>
        {rate.capped && (
          <p className="small stale-note" style={{ margin: '4px 0 0' }}>
            ⚠ Rajattu {s.click_rate_cap_hz} klikkiin/s (laskettu {num(rate.raw, 0)}/s)
          </p>
        )}
        {audio.running && <ClickDot />}

        <div className="field-label" style={{ marginTop: 14 }}>Aukko G</div>
        <div className="stepper">
          <button aria-label="Pienennä aukkoa" onClick={() => changeG(-1)} disabled={aperture <= STEPS[0]}>−</button>
          <span className="val" aria-live="polite">{num(aperture, aperture < 1 ? 1 : aperture % 1 ? 2 : 0)}</span>
          <button aria-label="Suurenna aukkoa" onClick={() => changeG(1)} disabled={aperture >= STEPS.at(-1)}>+</button>
        </div>

        {!audio.running ? (
          <button className="btn-primary big-btn" onClick={start} disabled={!d}>▶ Käynnistä ääni</button>
        ) : (
          <div className="row" style={{ gap: 8 }}>
            <button className="btn-secondary big-btn grow" onClick={() => geiger.setMuted(!audio.muted)} aria-pressed={audio.muted}>
              {audio.muted ? '🔈 Poista mykistys' : '🔇 Mykistä'}
            </button>
            <button className="btn-danger big-btn grow" onClick={() => geiger.stop()}>■ Pysäytä</button>
          </div>
        )}
        {now.error && <p className="error small">{now.error}</p>}
      </section>
      <p className="small muted">
        Jokainen klikki on satunnainen: odotusaika seuraavaan arvotaan eksponentiaalijakaumasta,
        kuten oikeassa Geiger-laskurissa. Keskimäärin klikkejä tulee λ sekunnissa.
        Ääni toimii vain, kun sovellus on auki ja näyttö päällä.
        {J === 0 && ' Vuo on nyt nolla, joten klikkejä ei tule.'}
        {d && !d.protons && ' Protonidataa ei saatu.'}
      </p>
    </div>
  );
}
