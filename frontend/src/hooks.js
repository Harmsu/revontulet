import { useCallback, useEffect, useRef, useState } from 'react';

// Hakee heti ja sitten intervalMs välein, kun välilehti on näkyvissä ja enabled on tosi.
// Kun välilehti palaa näkyviin, haetaan heti. Virhe ei pyyhi edellistä onnistunutta dataa.
export function usePolling(fn, intervalMs, { enabled = true, key = '' } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const load = useCallback(async () => {
    try {
      const data = await fnRef.current();
      setState({ data, error: null, loading: false });
    } catch (e) {
      setState(s => ({ ...s, error: e.message, loading: false }));
    }
  }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, intervalMs);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load, intervalMs, enabled, key]);
  return { ...state, reload: load };
}

// Uudelleenpiirto säännöllisesti (esim. "3 min sitten" -tekstit)
export function useTick(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
