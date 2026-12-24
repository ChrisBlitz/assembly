import { toast } from '@/lib/toast';

/** Pages that anyone signed in can open from a link, so the address is worth sharing along with the text. */
const SHAREABLE = /^\/(project|showcase|u)\//;

/**
 * Browser sharing with the same Share.share({ message }) call as React Native: the system share sheet where the browser
 * has one (Safari, Edge, mobile browsers), otherwise the text plus this page's link is copied to the clipboard.
 */
export const Share = {
  async share({ message, url }: { message?: string; url?: string; title?: string }): Promise<{ action: string }> {
    const link = url ?? (SHAREABLE.test(window.location.pathname) ? `${window.location.origin}${window.location.pathname}` : undefined);
    const text = [message, link && !message?.includes(link) ? link : null].filter(Boolean).join('\n');
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ text: message, url: link }); return { action: 'sharedAction' }; }
      catch (e) { if ((e as Error)?.name === 'AbortError') return { action: 'dismissedAction' }; /* fall back to copying */ }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ title: link ? 'Link copied' : 'Copied to clipboard', tone: 'info' });
      return { action: 'sharedAction' };
    } catch {
      toast.show({ title: 'Couldn’t copy. Your browser blocked the clipboard.', tone: 'error' });
      return { action: 'dismissedAction' };
    }
  },
};
