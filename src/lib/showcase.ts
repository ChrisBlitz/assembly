import { useQuery } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Project, User } from '@/types';
import type { EvidenceType } from '@/lib/sprint';

/** The public record of a shipped project: who was on the team and what each person verifiably did (migration 037). */
export interface Accomplishment { summary: string; myPart?: string; url?: string; evidence?: EvidenceType; at: string; acknowledgedBy?: string; acknowledgedAt?: string }
export interface ShowcaseMember { userId: string; role: string; isOwner: boolean; badge: boolean; milestones: string[]; tasksDone: number; accomplishments: Accomplishment[] }

export const showcaseKey = (projectId: string) => ['showcase', projectId] as const;

export function useShowcase(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: showcaseKey(projectId ?? ''), enabled: !!projectId && enabled, staleTime: 60_000, retry: 0,
    queryFn: async (): Promise<ShowcaseMember[]> => {
      const { data, error } = await supabase.rpc('project_showcase', { p_project: projectId });
      if (error) throw toError(error);
      return parseShowcase(data);
    },
  });
}

export function parseShowcase(data: any): ShowcaseMember[] {
  return ((data?.members ?? []) as any[]).map((m) => ({
    userId: m.user_id, role: m.role ?? '', isOwner: !!m.is_owner, badge: !!m.badge, milestones: (m.milestones ?? []).filter(Boolean), tasksDone: m.tasks_done ?? 0,
    accomplishments: ((m.accomplishments ?? []) as any[]).map((a) => ({ summary: a.summary ?? '', myPart: a.my_part ?? undefined, url: a.url ?? undefined, evidence: a.evidence ?? undefined, at: a.at, acknowledgedBy: a.acknowledged_by ?? undefined, acknowledgedAt: a.acknowledged_at ?? undefined })),
  }));
}

/** A plain-text version for sharing outside Assembly (messages, LinkedIn, a CV). Only verified facts and the team's own words. */
export function showcaseShareText(p: Pick<Project, 'name' | 'tagline' | 'shippedNote' | 'shippedBuilt' | 'techStack' | 'demoUrl' | 'githubUrl' | 'demoVideoUrl'>, members: ShowcaseMember[], users: Pick<User, 'id' | 'name'>[], forUserId?: string): string {
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? 'A teammate';
  const me = forUserId ? members.find((m) => m.userId === forUserId) : undefined;
  const lines = [
    `${p.name}: ${p.shippedNote || p.tagline}`,
    p.shippedBuilt ? `What we built: ${p.shippedBuilt}` : '',
    p.techStack.length ? `Built with ${p.techStack.join(', ')}` : '',
    me ? `My part (${me.role || 'team member'}): ${me.accomplishments.map((a) => a.myPart || a.summary).filter(Boolean).slice(0, 3).join('; ') || me.milestones.join(', ') || 'see the project'}${me.badge ? ' · Verified Builder' : ''}` : '',
    `Team: ${members.map((m) => `${name(m.userId)}${m.role ? ` (${m.role})` : ''}`).join(', ')}`,
    p.demoUrl ? `Live: ${p.demoUrl}` : '', p.githubUrl ? `Code: ${p.githubUrl}` : '', p.demoVideoUrl ? `Demo: ${p.demoVideoUrl}` : '',
    'Built and shipped on Assembly. Contributions are acknowledged by teammates.',
  ];
  return lines.filter(Boolean).join('\n');
}
