// In-memory AsyncStorage for tests (the real package needs a native or browser store).
export const store = new Map();
const AsyncStorage = {
  getItem: async (k) => store.get(k) ?? null,
  setItem: async (k, v) => { store.set(k, String(v)); },
  removeItem: async (k) => { store.delete(k); },
  multiGet: async (ks) => ks.map((k) => [k, store.get(k) ?? null]),
  clear: async () => { store.clear(); },
};
export default AsyncStorage;
