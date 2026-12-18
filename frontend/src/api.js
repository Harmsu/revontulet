const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const TOKEN_KEY = 'revontulet_token';

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = t => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* yksityinen tila */ } };
export const clearToken = () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* */ } };

async function raw(path, options = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error('Palvelimeen ei saada yhteyttä. Tarkista verkkoyhteys ja yritä uudelleen.');
  }
  // Ei automaattista uudelleenlatausta 401:llä: siivotaan token ja App näyttää kirjautumisen
  if (res.status === 401 && path !== '/api/auth/login') {
    clearToken();
    window.dispatchEvent(new Event('auth-expired'));
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || `Virhe ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res;
}

async function request(path, options) {
  const res = await raw(path, options);
  return res.status === 204 ? null : res.json();
}

const json = (method, body) => ({ method, body: JSON.stringify(body) });

// Tiedoston lataus kirjautuneena: haetaan blobina ja annetaan selaimelle tallennettavaksi
async function download(path) {
  const res = await raw(path);
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'revontulet';
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

export const api = {
  login: (username, password) => request('/api/auth/login', json('POST', { username, password })),

  now: () => request('/api/now'),
  cloud: () => request('/api/cloud'),
  oval: () => request('/api/aurora-oval'),

  locations: () => request('/api/locations'),
  createLocation: l => request('/api/locations', json('POST', l)),
  updateLocation: (id, l) => request(`/api/locations/${id}`, json('PUT', l)),
  activateLocation: id => request(`/api/locations/${id}/activate`, { method: 'POST' }),
  deleteLocation: id => request(`/api/locations/${id}`, { method: 'DELETE' }),

  settings: () => request('/api/settings'),
  updateSettings: s => request('/api/settings', json('PUT', s)),
  resetSettings: () => request('/api/settings/reset', { method: 'POST' }),

  sightings: seen => request(`/api/sightings${seen === undefined ? '' : `?seen=${seen}`}`),
  sighting: id => request(`/api/sightings/${id}`),
  sightingStats: () => request('/api/sightings/stats'),
  createSighting: s => request('/api/sightings', json('POST', s)),
  updateSighting: (id, s) => request(`/api/sightings/${id}`, json('PUT', s)),
  deleteSighting: id => request(`/api/sightings/${id}`, { method: 'DELETE' }),

  downloadBackup: () => download('/api/backup/json'),
  downloadCsv: () => download('/api/backup/csv'),
  restore: data => request('/api/backup/restore', json('POST', data)),
};
