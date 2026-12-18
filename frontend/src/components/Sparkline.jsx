// Delta-X viimeiset 90 minuuttia. Segmentit keltaisena alle dx_warn, punaisena alle dx_alert.
// Pystyakseli skaalautuu dataan; kynnysviivat piirretään, kun ne osuvat näkymään.
const W = 320;
const H = 90;
const PAD_L = 34;
const PAD_R = 6;
const PAD_Y = 8;

export default function Sparkline({ series, warn, alert }) {
  const pts = series.filter(p => typeof p.delta_x === 'number');
  if (pts.length < 2) return <p className="muted small">Ei riittävästi dataa sparklineen.</p>;
  const t0 = new Date(pts[0].time).getTime();
  const t1 = new Date(pts.at(-1).time).getTime();
  const vals = pts.map(p => p.delta_x);
  let lo = Math.min(...vals, 0);
  let hi = Math.max(...vals, 0);
  if (hi - lo < 20) { hi += 10; lo -= 10; }
  const x = t => PAD_L + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD_L - PAD_R);
  const y = v => PAD_Y + ((hi - v) / (hi - lo)) * (H - 2 * PAD_Y);
  const color = v => (v <= alert ? 'var(--alert)' : v <= warn ? 'var(--warn)' : 'var(--accent)');
  const lines = [];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1];
    const q = pts[i];
    lines.push(
      <line key={i} x1={x(new Date(p.time).getTime())} y1={y(p.delta_x)} x2={x(new Date(q.time).getTime())} y2={y(q.delta_x)}
        stroke={color(Math.min(p.delta_x, q.delta_x))} strokeWidth="2" strokeLinecap="round" />
    );
  }
  const inView = v => v >= lo && v <= hi;
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Delta-X viimeiset 90 minuuttia, nyt ${Math.round(vals.at(-1))} nT`}>
      <line className="zero" x1={PAD_L} x2={W - PAD_R} y1={y(0)} y2={y(0)} />
      {inView(warn) && <line className="thr-warn" x1={PAD_L} x2={W - PAD_R} y1={y(warn)} y2={y(warn)} />}
      {inView(alert) && <line className="thr-alert" x1={PAD_L} x2={W - PAD_R} y1={y(alert)} y2={y(alert)} />}
      <text x={PAD_L - 4} y={y(hi) + 4} textAnchor="end">{Math.round(hi)}</text>
      <text x={PAD_L - 4} y={y(lo)} textAnchor="end">{Math.round(lo)}</text>
      {lines}
    </svg>
  );
}
