import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';

/**
 * Activation milestones. Most are derived on the server from data we already store
 * (applications, memberships, finished tasks); these two have no other trace, so we record them once.
 * Fire-and-forget: measurement must never get in the way of the product.
 */
export type ActivationEvent = 'onboarding_completed' | 'first_project_viewed';

const sent = new Set<string>();
export async function track(uid: string, event: ActivationEvent): Promise<void> {
  const k = `engineered.activation.sent.${uid}.${event}`;
  if (sent.has(k)) return;
  sent.add(k);
  try {
    if (await AsyncStorage.getItem(k)) return;
    const { error } = await supabase.rpc('record_activation', { p_event: event });
    if (!error) await AsyncStorage.setItem(k, '1'); // otherwise try again next time (e.g. migration 016 not run yet)
  } catch { /* offline etc. */ }
}
