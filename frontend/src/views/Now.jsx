// Etusivu: katsomisarvio, tilannepalkki, pilvisyys ja pimeys, magneettinen poikkeama
import { api } from '../api.js';
import { usePolling, useTick } from '../hooks.js';
import { num, flux, time, age, isOld, DASH } from '../format.js';
import LocationSwitcher from '../components/LocationSwitcher.jsx';
import Sparkline from '../components/Sparkline.jsx';

const ASSESS_ICON = { katso: '✦', valmius: '◐', rauhallinen: '○' };

function Assessment({ a }) {
  return (
    <section className={`card assess ${a.state}`} aria-live="polite">
      <span className="ico" aria-hidden="true">{ASSESS_ICON[a.state]}</span>
      <div>
        <p className="title">{a.title}</p>
        <p className="reason">{a.reason}</p>
      </div>
    </section>
  );
}

function Tile({ label, value, unit, sub, wide }) {
  return (
    <div className={`tile${wide ? ' wide' : ''}`}>
      <div className="label">{label}</div>
      <div className="value">{value}{unit && value !== DASH && <small> {unit}</small>}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

function bzDirection(bz) {
  if (typeof bz !== 'number') return null;
  if (bz < 0) return 'etelään';
  if (bz > 0) return 'pohjoiseen';
  return null;
}

function StatusBar({ d, tick }) {
  const sw = d.solar_wind;
  const old = sw.stale || isOld(sw.time, tick);
  const kp = d.kp;
  return (
    <section className="card" aria-label="Tilannepalkki">
      <div className="card-head">
        <h2>Aurinkotuuli ja hiukkaset</h2>
        <span className={`small ${old ? 'stale-note' : 'muted'}`}>
          {old && <span aria-hidden="true">⚠ </span>}
          {old ? 'Vanhentunut: ' : ''}{age(sw.time, tick)}
        </span>
      </div>
      <div className="tiles">
        <Tile label="Nopeus" value={num(sw.speed_kms)} unit="km/s" />
        <Tile label="Bz" value={num(sw.bz_nt, 1)} unit="nT" sub={bzDirection(sw.bz_nt)} />
        <Tile label="Protonivuo ≥10 MeV" value={flux(d.protons?.flux_10mev_pfu)} unit="pfu" />
        <Tile label="Kp-indeksi" value={kp?.label?.replace('-', '−') ?? DASH}
          sub={kp?.g_scale ? <span className="badge warn">Myrsky {kp.g_scale}</span> : kp ? `päivitetty ${time(kp.time)}` : null} />
        <Tile wide label="L1 → Maa nykyisellä nopeudella"
          value={sw.arrival_min === null ? DASH : `noin ${sw.arrival_min} min`}
          sub="Karkea arvio: ei huomioi nopeuden muutoksia matkalla" />
      </div>
      {d.solar_wind_state && (
        <p className="small muted" style={{ margin: '10px 0 0' }}>
          Aurinkotuulen tila: <strong className="level-text">{d.solar_wind_state.state}</strong>
          {d.sustained && !d.sustained.available && ' (Bz-sarja puuttuu)'}
          {sw.source && ` · lähde ${sw.source}`}
        </p>
      )}
    </section>
  );
}

function Darkness({ dark }) {
  let text;
  if (dark.dark) text = 'Pimeää';
  else if (dark.no_darkness) text = 'Ei pimeää';
  else text = `Ei vielä pimeää, pimeää klo ${time(dark.dark_from)} alkaen`;
  return (
    <div>
      <div className="field-label">Pimeys</div>
      <div><strong>{text}</strong></div>
      <div className="small muted">Aurinko {num(dark.sun_elevation, 1)}° horisontista</div>
    </div>
  );
}

function CloudCard({ d, cloud, maxPct }) {
  const points = cloud.data?.points ?? [];
  const nowPct = cloud.data?.now_pct ?? d.cloud.now_pct;
  const startIdx = Math.max(0, points.findIndex(p => new Date(p.time).getTime() > Date.now() - 3600000));
  const hours = points.slice(startIdx, startIdx + 7);
  return (
    <section className="card" aria-label="Pilvisyys ja pimeys">
      <div className="row spread wrap" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="field-label">Pilvisyys nyt</div>
          <div><strong className="num">{nowPct === null || nowPct === undefined ? DASH : `${num(nowPct)} %`}</strong>
            {typeof nowPct === 'number' && (
              <span className={`badge ${nowPct <= maxPct ? 'ok' : ''}`} style={{ marginLeft: 8 }}>
                {nowPct <= maxPct ? 'riittävän selkeää' : 'liian pilvistä'}
              </span>
            )}
          </div>
        </div>
        <Darkness dark={d.darkness} />
      </div>
      {hours.length > 0 && (
        <div className="hours" aria-label="Pilvisyys seuraavina tunteina">
          {hours.map(p => (
            <div key={p.time} className={p.pct > maxPct ? 'over' : ''}>
              <div className="bar"><i style={{ height: `${p.pct ?? 0}%` }} /></div>
              <div className="p">{p.pct === null ? DASH : num(p.pct)}</div>
              <div className="h">{time(p.time).replace(/\.\d\d$/, '')}</div>
            </div>
          ))}
        </div>
      )}
      {cloud.error && <p className="error small">{cloud.error}</p>}
      <p className="tiny muted" style={{ margin: '8px 0 0' }}>Pilvisyys: Ilmatieteen laitos, avoin data (CC BY 4.0)</p>
    </section>
  );
}

function Magnetic({ m, s }) {
  if (!m) return null;
  const series = m.series.filter(p => new Date(p.time).getTime() > new Date(m.time).getTime() - 90 * 60000);
  const levelCls = m.level === 'voimakas lahti' ? 'voimakas' : m.level === 'lahti' ? 'lahti' : '';
  return (
    <section className="card" aria-label="Magneettinen poikkeama">
      <div className="card-head">
        <h2>Magneettikenttä (ΔX)</h2>
        <span className="small muted">GOES-{m.satellite ?? DASH}{m.stale && <span className="stale-note"> · ⚠ vanhentunut</span>}</span>
      </div>
      <div className="row wrap" style={{ gap: 16 }}>
        <div><span className="field-label">ΔX nyt</span><strong className="num">{num(m.delta_x, 1)} nT</strong></div>
        <div><span className="field-label">dX/dt</span><strong className="num">{num(m.dxdt, 1)} nT/min</strong></div>
        <div>
          <span className="field-label">Tila</span>
          {m.level
            ? <strong className={`level-text ${levelCls}`}>⚠ {m.level}</strong>
            : <strong>ei poikkeamaa</strong>}
        </div>
      </div>
      <Sparkline series={series} warn={s.dx_warn} alert={s.dx_alert} />
      <a className="link-row" href="#/minutes">Minuuttidata <span aria-hidden="true">›</span></a>
    </section>
  );
}

export default function Now({ now, locations, onActivate, locVersion }) {
  const tick = useTick(30000);
  const cloud = usePolling(api.cloud, 30000, { key: `cloud${locVersion}` });
  const d = now.data;
  return (
    <div className="container">
      <div className="topbar">
        <h1>Revontulet</h1>
        <LocationSwitcher locations={locations} onActivate={onActivate} />
      </div>
      {now.error && (
        <div className="card">
          <p className="error" role="alert">{d ? 'Päivitys epäonnistui: ' : ''}{now.error}</p>
          <button className="btn-secondary" onClick={now.reload}>Yritä uudelleen</button>
        </div>
      )}
      {!d && now.loading && <p className="empty">Haetaan avaruussäätä…</p>}
      {d && (
        <>
          <Assessment a={d.assessment} />
          <StatusBar d={d} tick={tick} />
          <CloudCard d={d} cloud={cloud} maxPct={d.settings.cloud_max_pct} />
          <Magnetic m={d.magnetic} s={d.settings} />
          {Object.keys(d.errors).length > 0 && (
            <p className="small stale-note">⚠ Osa datasta puuttuu: {Object.keys(d.errors).join(', ').replaceAll('_', ' ')}</p>
          )}
          <p className="tiny muted">Mittaukset: NOAA SWPC. Arvio perustuu mittauksiin ja omiin kynnysarvoihisi.</p>
        </>
      )}
    </div>
  );
}
