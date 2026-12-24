import { Linking } from 'react-native';
import { toast } from '@/lib/toast';

/** Open a link the user tapped. Adds https:// when it's missing, and says so when it can't be opened (instead of doing nothing). */
export async function openUrl(raw: string | undefined | null): Promise<void> {
  const url = (raw ?? '').trim();
  if (!url) return;
  const full = /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
  try {
    await Linking.openURL(full);
  } catch {
    toast.show({ title: 'Couldn’t open that link', message: url.length > 60 ? `${url.slice(0, 57)}…` : url, tone: 'error' });
  }
}
