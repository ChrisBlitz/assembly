// Mocks for everything that needs a phone, a network or a native module, so components can render in isolation.
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(async () => {}), notificationAsync: jest.fn(async () => {}), selectionAsync: jest.fn(async () => {}), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('expo-router', () => ({ usePathname: () => '/edit-profile', router: { push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn(), dismiss: jest.fn(), canGoBack: jest.fn(() => false) }, useFocusEffect: jest.fn(), useLocalSearchParams: () => ({}), useNavigation: () => ({ dispatch: jest.fn() }), usePreventRemove: jest.fn(), Link: 'Link' }));
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));
// Realtime channels and Edge Functions are inert in tests: subscriptions never fire, invocations resolve empty.
const fakeChannel = () => { const c: any = { on: () => c, subscribe: () => c, track: async () => 'ok', untrack: async () => 'ok', presenceState: () => ({}) }; return c; };
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(async () => ({ data: null, error: null })), from: jest.fn(), auth: { getSession: async () => ({ data: { session: null } }) }, storage: { from: jest.fn() },
  channel: jest.fn(() => fakeChannel()), removeChannel: jest.fn(), functions: { invoke: jest.fn(async () => ({ data: null, error: null })) } } }));
jest.mock('react-native-reanimated', () => require('./reanimated-mock'));
jest.mock('react-native-worklets', () => ({}));
// A controllable fake of the app's data store: tests set `__state` and components read it exactly as they would the real one.
jest.mock('@/lib/store', () => {
  const fns: Record<string, jest.Mock> = {};
  const state: any = { me: { id: 'me', name: 'Me Myself', skills: [], interests: [], weeklyHours: 8, experience: 'Intermediate', languages: ['English'], hue: 200 }, users: [], projects: [], applications: [] };
  return {
    __state: state,
    useStore: (sel: any) => sel(state),
    useStoreStatus: () => ({ refreshError: null, ready: true }),
    // The same jest.fn comes back each time an action is read, so tests can assert on calls like actions.updateMe.
    __fns: fns,
    actions: new Proxy({}, { get: (_t: any, k: string) => (fns[k] ??= jest.fn(async () => {})) }),
    keys: {},
  };
});
beforeEach(() => { try { require('@/lib/safety').__state.ids = []; } catch {} });
jest.mock('@/lib/saved', () => ({
  useSaved: () => ({ ids: [], saved: new Set<string>(), toggle: jest.fn(async () => {}), isLoading: false }),
  useRecent: () => ({ ids: [], reload: jest.fn() }),
  addRecent: jest.fn(async () => {}),
}));
jest.mock('@/lib/auth', () => ({ useSession: () => ({ session: { user: { id: 'me' } }, loading: false }), auth: {} }));
jest.mock('@/lib/trust', () => ({ ...jest.requireActual('@/lib/trust'), useTrust: () => ({ contributions: [], vouches: [], claims: [], confirmations: [], isLoading: false }) }));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `assembly://${path}`, getInitialURL: jest.fn(async () => null), addEventListener: jest.fn(() => ({ remove: jest.fn() })) }));
jest.mock('@/lib/notifications', () => ({ useNotifications: () => ({ unread: 0, items: [], isLoading: false, error: null, refetch: jest.fn() }), useNotificationActions: () => ({ markRead: jest.fn(), markAllRead: jest.fn() }), describe: jest.fn() }));
// Tests must never touch the real network. Anything that fetches gets a quick "service unavailable".
(globalThis as any).fetch = jest.fn(async () => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) }));
jest.mock('expo-notifications', () => ({ setNotificationHandler: jest.fn(), getPermissionsAsync: jest.fn(async () => ({ status: 'undetermined' })), requestPermissionsAsync: jest.fn(async () => ({ status: 'denied' })), getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[test-token-0123456789]' })), addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })), setNotificationChannelAsync: jest.fn(), AndroidImportance: { DEFAULT: 3 } }));
jest.mock('@/lib/push', () => ({ askForPush: jest.fn(async () => {}), syncPushToken: jest.fn(async () => 'undetermined'), unregisterPush: jest.fn(async () => {}), setupNotificationHandler: jest.fn(), onNotificationTap: jest.fn(() => () => {}) }));
// Blocking: tests set `__state.ids` to choose who is blocked.
jest.mock('@/lib/safety', () => {
  const actual = jest.requireActual('@/lib/safety');
  const state: { ids: string[] } = { ids: [] };
  const fns: Record<string, jest.Mock> = { block: jest.fn(async () => {}), unblock: jest.fn(async () => {}), reportContent: jest.fn(async () => {}) };
  return { ...actual, __state: state, __fns: fns, reportContent: fns.reportContent,
    useBlocks: () => ({ ids: state.ids, blocked: new Set(state.ids), isBlocked: (id?: string) => !!id && state.ids.includes(id), block: fns.block, unblock: fns.unblock, isLoading: false }) };
});
