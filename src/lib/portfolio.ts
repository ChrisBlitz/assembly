import { Share } from '@/lib/share';
import type { User } from '@/types';

/**
 * Share a portfolio. The link opens the profile for people who have Assembly;
 * the message itself carries the credible part (verified shipped work) for everyone else.
 */
export function shareProfile(user: User, shipped: string[], vouches: number) {
  const lines = [
    `${user.name}${user.headline ? ` — ${user.headline}` : ''}`,
    shipped.length ? `Shipped on Assembly: ${shipped.slice(0, 4).join(', ')}${shipped.length > 4 ? ` +${shipped.length - 4} more` : ''}` : 'Building on Assembly',
    vouches ? `${vouches} teammate ${vouches === 1 ? 'vouch' : 'vouches'}` : '',
    `assembly://u/${user.id}`,
  ].filter(Boolean);
  return Share.share({ message: lines.join('\n') }).catch(() => {});
}
