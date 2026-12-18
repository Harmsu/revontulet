// Muistivälimuisti ulkoisille hauille. Samanaikaiset pyynnöt jakavat saman haun.
// Jos haku epäonnistuu, palautetaan viimeisin onnistunut arvo merkinnällä stale: true.
// Jos aiempaa arvoa ei ole, virhe heitetään eteenpäin (ei keksittyjä arvoja).
const store = new Map(); // key -> { value, at, promise }

export async function cached(key, ttlMs, load) {
  const e = store.get(key);
  if (e && 'value' in e && Date.now() - e.at < ttlMs) {
    return { data: e.value, fetchedAt: e.at, stale: false };
  }
  if (e?.promise) return e.promise;
  const promise = load().then(
    value => {
      const at = Date.now();
      store.set(key, { value, at });
      return { data: value, fetchedAt: at, stale: false };
    },
    err => {
      const old = store.get(key);
      if (old && 'value' in old) {
        store.set(key, { value: old.value, at: old.at });
        return { data: old.value, fetchedAt: old.at, stale: true, error: err.message };
      }
      store.delete(key);
      throw err;
    }
  );
  store.set(key, { ...e, promise });
  return promise;
}

export const clearCache = () => store.clear();
