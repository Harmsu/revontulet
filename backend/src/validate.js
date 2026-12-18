// Syötteiden tarkistus. Virheet heitetään HttpErrorina, app.js muuntaa ne vastaukseksi.

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const bad = msg => new HttpError(400, msg);
export const notFound = (msg = 'Ei löytynyt') => new HttpError(404, msg);
export const conflict = msg => new HttpError(409, msg);

export function id(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) throw notFound();
  return n;
}

// Tyhjä merkkijono -> null. maxLen merkkiä.
export function text(value, field, { required = false, maxLen = 100 } = {}) {
  if (value === undefined || value === null) {
    if (required) throw bad(`${field} vaaditaan`);
    return null;
  }
  if (typeof value !== 'string') throw bad(`${field}: virheellinen arvo`);
  const t = value.trim().replace(/\s+/g, ' ');
  if (!t) {
    if (required) throw bad(`${field} vaaditaan`);
    return null;
  }
  if (t.length > maxLen) throw bad(`${field} on liian pitkä (max ${maxLen} merkkiä)`);
  return t;
}

// Muistiinpano: rivinvaihdot säilyvät
export function note(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw bad('Muistiinpano: virheellinen arvo');
  const t = value.trim();
  if (t.length > 2000) throw bad('Muistiinpano on liian pitkä (max 2000 merkkiä)');
  return t || null;
}

// Luku: numero tai merkkijono ("-7,5" / "-7.5"). Tyhjä -> null, jos optional.
export function number(value, field, { min = -Infinity, max = Infinity, int = false, optional = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (optional) return null;
    throw bad(`${field} vaaditaan`);
  }
  const n = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'));
  if (!Number.isFinite(n) || (int && !Number.isInteger(n))) throw bad(`${field}: virheellinen luku`);
  if (n < min || n > max) throw bad(`${field}: sallittu väli ${min}…${max}`);
  return n;
}

export function bool(value, field) {
  if (typeof value !== 'boolean') throw bad(`${field}: virheellinen arvo`);
  return value;
}

// ISO-aikaleima aikavyöhykkeellä (esim. 2026-12-15T21:30:00Z tai +02:00) -> Date
export function timestamp(value, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw bad(`${field}: virheellinen aika`);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw bad(`${field}: virheellinen aika`);
  return d;
}

export function optionalId(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) throw bad(`${field}: virheellinen arvo`);
  return n;
}

export const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
