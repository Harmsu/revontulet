// Suomalaiset muotoilut: 5.6.2026, klo 21.30, desimaalipilkku. Puuttuva arvo on viiva, ei nolla.
const TZ = 'Europe/Helsinki';
export const DASH = '–';

export const isNum = v => typeof v === 'number' && Number.isFinite(v);

export function num(v, digits = 0) {
  if (!isNum(v)) return DASH;
  return v.toLocaleString('fi-FI', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// Protonivuo: pienet arvot kahdella merkitsevällä numerolla, isot kokonaislukuina
export function flux(v) {
  if (!isNum(v)) return DASH;
  if (v >= 100) return num(v, 0);
  return v.toLocaleString('fi-FI', { maximumSignificantDigits: 2 });
}

const timeFmt = new Intl.DateTimeFormat('fi-FI', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('fi-FI', { timeZone: TZ, day: 'numeric', month: 'numeric', year: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat('fi-FI', { timeZone: TZ, weekday: 'short' });

export const time = iso => (iso ? timeFmt.format(new Date(iso)) : DASH);
export const date = iso => (iso ? dateFmt.format(new Date(iso)) : DASH);
export const dateTime = iso => (iso ? `${weekdayFmt.format(new Date(iso))} ${date(iso)} klo ${time(iso)}` : DASH);

// Datan ikä: "nyt", "3 min sitten", "2 h 5 min sitten"
export function age(iso, now = Date.now()) {
  if (!iso) return DASH;
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'nyt';
  if (min < 60) return `${min} min sitten`;
  const h = Math.floor(min / 60);
  return `${h} h ${min % 60} min sitten`;
}

export const STALE_MS = 10 * 60 * 1000;
export const isOld = (iso, now = Date.now()) => !iso || now - new Date(iso).getTime() > STALE_MS;

// <input type="datetime-local"> <-> ISO (selaimen aikavyöhyke, käytännössä Suomen aika)
export function toLocalInput(iso) {
  const d = iso ? new Date(iso) : new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = s => new Date(s).toISOString();

export const SKY_LABELS = { selkea: 'Selkeä', puolipilvinen: 'Puolipilvinen', pilvinen: 'Pilvinen' };
