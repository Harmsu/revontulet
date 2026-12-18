// Minuuttidata (Nyt-näkymän alasivu): uusin ylhäällä, sama /api/now-vastaus
import { num, time, DASH } from '../format.js';

export default function Minutes({ now }) {
  const m = now.data?.magnetic;
  const s = now.data?.settings;
  const rows = m ? [...m.series].reverse() : [];
  const cls = dx => (typeof dx !== 'number' || !s ? '' : dx <= s.dx_alert ? 'voimakas' : dx <= s.dx_warn ? 'lahti' : '');
  return (
    <div className="container">
      <div className="topbar">
        <button className="back" onClick={() => { window.location.hash = '#/'; }}>‹ Nyt</button>
        <span className="small muted">GOES-{m?.satellite ?? DASH} · perustaso {num(m?.baseline, 1)} nT</span>
      </div>
      <h1>Minuuttidata</h1>
      {now.error && <p className="error">{now.error}</p>}
      {!m && !now.loading && <p className="empty">Magnetometridataa ei ole saatavilla.</p>}
      {m && (
        <div className="table-wrap" tabIndex={0} aria-label="Magnetometrin minuuttilukemat">
          <table>
            <thead>
              <tr><th>Aika</th><th>Hp</th><th>He</th><th>Hn</th><th>ΔX</th><th>dX/dt</th></tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const c = cls(r.delta_x);
                return (
                  <tr key={r.time}>
                    <td>{time(r.time)}</td>
                    <td>{num(r.hp, 1)}</td>
                    <td>{num(r.he, 1)}</td>
                    <td>{num(r.hn, 1)}</td>
                    <td className={c}>{c && <><span aria-hidden="true">⚠ </span><span className="sr-only">{c === 'voimakas' ? 'voimakas lahti ' : 'lahti '}</span></>}{num(r.delta_x, 1)}</td>
                    <td>{num(r.dxdt, 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="tiny muted">Arvot nT. ΔX = Hp − Hp:n mediaani viimeisen {s?.baseline_hours ?? DASH} tunnin ajalta.
        Keltainen: alle {num(s?.dx_warn)} nT (lahti), punainen: alle {num(s?.dx_alert)} nT (voimakas lahti).</p>
    </div>
  );
}
