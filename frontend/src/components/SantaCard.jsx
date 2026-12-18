// Joulupukki-välilehden sisältö: lähtölaskenta jouluaattoon ja Pukin seurantapalvelut
import { SANTA_TRACKERS, santaState, countdownText, startText } from '../santa.js';

function Body({ s, assessment }) {
  if (s.state === 'countdown') return <p className="santa-count">{countdownText(s)}</p>;
  if (s.state === 'eve') {
    if (!assessment) return null;
    return <p className="small">Taivas tänään: <strong>{assessment.title}</strong>{assessment.reason && `. ${assessment.reason}`}</p>;
  }
  if (s.state === 'over') return <p className="small muted">Välilehden voi piilottaa Asetuksista.</p>;
  return null;
}

const TITLES = {
  countdown: 'Joulupukki',
  eve: 'Joulupukki on liikkeellä',
  christmas: 'Hyvää joulua',
  over: 'Joulu meni jo',
};

export default function SantaCard({ assessment, tick }) {
  const s = santaState(tick);
  return (
    <section className="card" aria-label="Joulupukki" data-testid="santa-card">
      <div className="card-head"><h2>{TITLES[s.state]}</h2></div>
      <Body s={s} assessment={assessment} />
      <ul className="santa-links">
        {SANTA_TRACKERS.map(t => (
          <li key={t.name}>
            <a className="link-row" href={t.url} rel="noopener noreferrer">
              {t.name} <span aria-hidden="true">↗</span>
            </a>
            {t.hint && <div className="tiny muted">{t.hint}</div>}
            {t.start && (
              <div className="tiny muted">
                Viime vuonna seuranta alkoi {startText(t.start, tick)}. Viime vuoden tieto, tarkista palvelusta.
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
