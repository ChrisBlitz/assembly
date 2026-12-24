import { useQuery } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/**
 * Public, opt-in, work-only pages (migration 058). Read through two database functions that signed-out visitors may call;
 * they return nothing unless the person (or, for a showcase, the founder) switched the page on.
 */
export interface PublicWork { summary: string; myPart?: string; url?: string; acknowledgedAt?: string }
export interface PublicTeammate { role: string; isFounder: boolean; name?: string; handle?: string; badge?: boolean; work: PublicWork[] }
export interface PublicProject { id: string; name: string; tagline: string; shippedAt: string; shippedNote?: string; built?: string; tech: string[]; demoUrl?: string; githubUrl?: string; demoVideoUrl?: string; role?: string; isFounder?: boolean; badge?: boolean; showcasePublic?: boolean; myWork: PublicWork[]; team: PublicTeammate[] }
export interface PublicProfile { name: string; handle: string; headline: string; skills: string[]; avatarUrl?: string; hue: number; verified: boolean; projects: PublicProject[] }

export const SITE = 'https://www.assemblyapp.dev';
export const publicProfileUrl = (handle: string) => `${SITE}/b/${handle}`;
export const publicShowcaseUrl = (projectId: string) => `${SITE}/built/${projectId}`;

const work = (w: any): PublicWork => ({ summary: w.summary ?? '', myPart: w.my_part ?? undefined, url: w.url ?? undefined, acknowledgedAt: w.acknowledged_at ?? undefined });
const mate = (m: any): PublicTeammate => ({ role: m.role ?? 'Teammate', isFounder: !!m.is_founder, name: m.name ?? undefined, handle: m.handle ?? undefined, badge: m.badge ?? undefined, work: (m.work ?? []).map(work) });
export const toPublicProject = (p: any): PublicProject => ({
  id: p.id, name: p.name, tagline: p.tagline ?? '', shippedAt: p.shipped_at, shippedNote: p.shipped_note ?? undefined, built: p.built ?? undefined, tech: p.tech ?? [],
  demoUrl: p.demo_url ?? undefined, githubUrl: p.github_url ?? undefined, demoVideoUrl: p.demo_video_url ?? undefined, role: p.role ?? undefined, isFounder: p.is_founder ?? undefined,
  badge: p.badge ?? undefined, showcasePublic: p.showcase_public ?? undefined, myWork: (p.my_work ?? []).map(work), team: (p.team ?? []).map(mate),
});
export const toPublicProfile = (j: any): PublicProfile | null => (!j ? null : {
  name: j.name, handle: j.handle, headline: j.headline ?? '', skills: j.skills ?? [], avatarUrl: j.avatar_url ?? undefined, hue: j.hue ?? 200, verified: !!j.verified,
  projects: (j.projects ?? []).map(toPublicProject),
});

export function usePublicProfile(handle: string | undefined) {
  return useQuery({
    queryKey: ['public', 'profile', handle ?? ''], enabled: !!handle, retry: 0, staleTime: 60_000,
    queryFn: async () => { const { data, error } = await supabase.rpc('public_builder_profile', { p_handle: handle }); if (error) throw toError(error); return toPublicProfile(data); },
  });
}
export function usePublicShowcase(id: string | undefined) {
  return useQuery({
    queryKey: ['public', 'showcase', id ?? ''], enabled: !!id && /^[0-9a-f-]{36}$/i.test(id), retry: 0, staleTime: 60_000,
    queryFn: async () => { const { data, error } = await supabase.rpc('public_project_showcase', { p_project: id }); if (error) throw toError(error); return data ? toPublicProject(data) : null; },
  });
}
