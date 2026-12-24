// Plain Node can't load React Native or NetInfo; the realtime hooks are inert in unit tests (pure helpers are tested directly).
export const useLiveChanges = () => 'down';
let n = 0;
export const newClientId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
