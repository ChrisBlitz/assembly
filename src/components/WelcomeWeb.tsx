import type { StarterPick } from '@/lib/starterPicks';
import type { Project, User } from '@/types';

/** The browser's full-screen welcome (WelcomeWeb.web.tsx). Phones never show it. */
export function WelcomeWeb(_: { me: User; projects: Project[]; users: User[]; picks: StarterPick[]; busy: boolean; onGo: (target?: string) => void }) {
  return null;
}
