/**
 * Push notifications in the browser: there are none (Expo push tokens are for phones), so these are no-ops with the
 * same signatures as push.ts. This keeps expo-notifications out of the web bundle and, more importantly, stops the
 * browser asking "Allow notifications?" for alerts that could never arrive. The in-app Inbox works as normal.
 */
export function setupNotificationHandler() {}
export async function syncPushToken(): Promise<'granted' | 'denied' | 'undetermined' | 'unavailable'> { return 'unavailable'; }
export async function askForPush(_uid: string): Promise<void> {}
export async function unregisterPush(): Promise<void> {}
export function onNotificationTap(_go: () => void): () => void { return () => {}; }
