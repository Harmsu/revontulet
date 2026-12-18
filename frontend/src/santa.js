// Joulupukki-kortti: Pukin seurantapalvelut ja kortin tila Suomen ajassa.
// Aloitusajat ovat edellisen vuoden ohjeista, ja kortti näyttää ne vain vihjeenä. Päivitä käsin vuosittain.
const TZ = 'Europe/Helsinki';

// start: viime vuoden aloitusaika UTC:nä (kuukausi, päivä, tunti), null = ei tiedossa
export const SANTA_TRACKERS = [
  {
    name: 'Flightradar24', url: 'https://www.flightradar24.com',
    hint: 'Hae tunnuksella SANTA1, HOHOHO tai R3DNO53.',
    start: { month: 12, day: 23, hourUtc: 19 },
  },
  { name: 'NORAD Tracks Santa', url: 'https://www.noradsanta.org', start: null },
  { name: 'Google Santa Tracker', url: 'https://santatracker.google.com', start: null },
];

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

// Kellonaika Suomessa numeroina
function helsinkiParts(ms) {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute };
}

// Suomen ajan keskiyö (päivän alku) UTC-millisekunteina
export function helsinkiMidnight(year, month, day) {
  const guess = Date.UTC(year, month - 1, day);
  const p = helsinkiParts(guess);
  const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - guess;
  return guess - offset;
}

// Kortin tila nykyisen vuoden 24.12. mukaan:
// countdown (ennen aattoa) | eve (24.12.) | christmas (25.–26.12.) | over (27.12. alkaen)
export function santaState(now = Date.now()) {
  const p = helsinkiParts(now);
  if (p.month === 12 && p.day === 24) return { state: 'eve' };
  if (p.month === 12 && (p.day === 25 || p.day === 26)) return { state: 'christmas' };
  if (p.month === 12 && p.day >= 27) return { state: 'over' };
  const left = helsinkiMidnight(p.year, 12, 24) - now;
  return { state: 'countdown', days: Math.floor(left / 86400000), hours: Math.floor((left % 86400000) / 3600000) };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function countdownText({ days, hours }) {
  if (days === 0 && hours === 0) return 'Alle tunti jouluaattoon';
  const d = days > 0 ? `${plural(days, 'päivä', 'päivää')} ` : '';
  return `${d}${plural(hours, 'tunti', 'tuntia')} jouluaattoon`;
}

// Viime vuoden aloitusaika tämän vuoden päivämäärällä Suomen aikaan, esim. "23.12. klo 21.00"
export function startText(start, now = Date.now()) {
  const ms = Date.UTC(helsinkiParts(now).year, start.month - 1, start.day, start.hourUtc);
  const p = helsinkiParts(ms);
  return `${p.day}.${p.month}. klo ${p.hour}.${String(p.minute).padStart(2, '0')}`;
}
