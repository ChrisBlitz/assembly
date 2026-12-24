// In-memory stand-in for the device keychain, with a switch to simulate it failing.
export const store = new Map();
export const control = { fail: false };
export const AFTER_FIRST_UNLOCK = 'AFTER_FIRST_UNLOCK';
const guard = () => { if (control.fail) throw new Error('keychain unavailable'); };
export const getItemAsync = async (k) => { guard(); return store.get(k) ?? null; };
export const setItemAsync = async (k, v) => { guard(); store.set(k, String(v)); };
export const deleteItemAsync = async (k) => { guard(); store.delete(k); };
