import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

/**
 * Push notifications. The phone registers an Expo push token with the database; the database sends a push whenever
 * a notification is created (migration 021). Every function here fails quietly: push is a convenience, never a requirement.
 */
const askedKey = (uid: string) => `engineered.push.asked.${uid}`;
const TOKEN_KEY = 'engineered.push.token';

/** Show alerts while the app is open, without sound or badge. Call once at startup. */
export function setupNotificationHandler() {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
  } catch { /* unsupported environment */ }
}

async function currentToken(): Promise<string | null> {
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
    const t = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return t.data;
  } catch { return null; }   // Expo Go on Android, simulators, no project id…
}

/** If permission was already granted, make sure the database has this phone's current token. Never prompts. */
export async function syncPushToken(): Promise<'granted' | 'denied' | 'undetermined' | 'unavailable'> {
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted') return perm.status === 'denied' ? 'denied' : 'undetermined';
    const token = await currentToken();
    if (!token) return 'unavailable';
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });   // fails harmlessly before migration 021
    if (error) return 'unavailable';
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return 'granted';
  } catch { return 'unavailable'; }
}

/** Ask for permission once per person, at a moment when the benefit is obvious (just applied, just published). */
export async function askForPush(uid: string): Promise<void> {
  try {
    if (await AsyncStorage.getItem(askedKey(uid))) { await syncPushToken(); return; }
    await AsyncStorage.setItem(askedKey(uid), '1');
    // eslint-disable-next-line import/namespace -- AndroidImportance is re-exported at runtime via `export *`; the lint rule can't follow that
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'Assembly', importance: Notifications.AndroidImportance.DEFAULT });
    const res = await Notifications.requestPermissionsAsync();
    if (res.status === 'granted') await syncPushToken();
  } catch { /* the person can enable notifications later in Settings */ }
}

/** On sign-out: stop sending this phone's alerts to the account that is leaving. */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) { await supabase.rpc('unregister_push_token', { p_token: token }); await AsyncStorage.removeItem(TOKEN_KEY); }
  } catch { /* best effort */ }
}

/** Tapping a push opens the notifications list. Returns a function that stops listening. */
export function onNotificationTap(go: () => void): () => void {
  try {
    const sub = Notifications.addNotificationResponseReceivedListener(() => go());
    return () => sub.remove();
  } catch { return () => {}; }
}
