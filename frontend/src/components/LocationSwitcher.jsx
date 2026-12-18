// Aktiivisen sijainnin vaihto yläpalkista
import { useState } from 'react';
import { useToast } from './Toast.jsx';

export default function LocationSwitcher({ locations, onActivate }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const active = locations.find(l => l.is_active);
  if (!active) return null;
  async function change(e) {
    setBusy(true);
    try {
      await onActivate(Number(e.target.value));
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <select className="loc-select" aria-label="Sijainti" value={active.id} onChange={change} disabled={busy}>
      {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
    </select>
  );
}
