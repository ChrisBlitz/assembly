import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/trustCare';

/** Team notes (decision log + documentation pages), peer feedback, the case study and the Slack/Discord link. SQL 061. */
export interface Decision { id: string; title: string; why: string; decidedOn: string; authorId: string; createdAt: string }
export interface Doc { id: string; title: string; body: string; authorId: string; updatedBy: string | null; updatedAt: string }

// The tables are new, so they are not in the generated types yet.
const from = (t: string) => (supabase as unknown as { from: (t: string) => any }).from(t);
const ok = <T,>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw toError(r.error); return r.data; };

export const useDecisions = (projectId: string) => useQuery({
  queryKey: ['notes', 'decisions', projectId], retry: 0,
  queryFn: async (): Promise<Decision[]> => (ok<any[]>(await from('project_decisions').select('*').eq('project_id', projectId).order('decided_on', { ascending: false }).order('created_at', { ascending: false }).limit(200)) ?? [])
    .map((r) => ({ id: r.id, title: r.title, why: r.why ?? '', decidedOn: r.decided_on, authorId: r.author_id, createdAt: r.created_at })),
});
export function useDecisionActions(projectId: string) {
  const qc = useQueryClient(); const refresh = () => qc.invalidateQueries({ queryKey: ['notes', 'decisions', projectId] });
  return {
    add: useMutation({ mutationFn: async (v: { title: string; why: string }) => { ok(await from('project_decisions').insert({ project_id: projectId, title: v.title.trim(), why: v.why.trim() })); }, onSuccess: refresh }),
    remove: useMutation({ mutationFn: async (id: string) => { ok(await from('project_decisions').delete().eq('id', id)); }, onSuccess: refresh }),
  };
}

export const useDocs = (projectId: string) => useQuery({
  queryKey: ['notes', 'docs', projectId], retry: 0,
  queryFn: async (): Promise<Doc[]> => (ok<any[]>(await from('project_docs').select('*').eq('project_id', projectId).order('updated_at', { ascending: false }).limit(100)) ?? [])
    .map((r) => ({ id: r.id, title: r.title, body: r.body ?? '', authorId: r.author_id, updatedBy: r.updated_by ?? null, updatedAt: r.updated_at })),
});
export function useDocActions(projectId: string) {
  const qc = useQueryClient(); const refresh = () => qc.invalidateQueries({ queryKey: ['notes', 'docs', projectId] });
  return {
    save: useMutation({ mutationFn: async (v: { id?: string; title: string; body: string }) => {
      if (v.id) ok(await from('project_docs').update({ title: v.title.trim(), body: v.body }).eq('id', v.id));
      else ok(await from('project_docs').insert({ project_id: projectId, title: v.title.trim(), body: v.body }));
    }, onSuccess: refresh }),
    remove: useMutation({ mutationFn: async (id: string) => { ok(await from('project_docs').delete().eq('id', id)); }, onSuccess: refresh }),
  };
}

export const givePeerFeedback = (projectId: string, to: string, strengths: string, suggestion: string) => rpc('give_peer_feedback', { p_project: projectId, p_to: to, p_strengths: strengths, p_suggestion: suggestion });
export interface PeerNote { projectId: string; projectName: string; strengths: string; suggestion: string; createdAt: string }
export const useMyPeerFeedback = () => useQuery({ queryKey: ['peer-feedback', 'mine'], retry: 0, queryFn: async (): Promise<PeerNote[]> => ((await rpc<any[]>('my_peer_feedback')) ?? []).map((r) => ({ projectId: r.project_id, projectName: r.project_name, strengths: r.strengths, suggestion: r.suggestion ?? '', createdAt: r.created_at })) });
export const useGivenFeedback = (projectId: string) => useQuery({ queryKey: ['peer-feedback', 'given', projectId], retry: 0, queryFn: async () => (ok<any[]>(await from('peer_feedback').select('to_user, strengths, suggestion').eq('project_id', projectId)) ?? []).map((r) => ({ toUser: r.to_user as string, strengths: r.strengths as string, suggestion: (r.suggestion ?? '') as string })) });

export const useHasWebhook = (projectId: string, enabled: boolean) => useQuery({ queryKey: ['webhook', projectId], enabled, retry: 0, queryFn: async () => (await rpc<boolean>('has_project_webhook', { p_project: projectId })) === true });
export const setWebhook = (projectId: string, url: string) => rpc('set_project_webhook', { p_project: projectId, p_url: url });
export async function saveCaseStudy(projectId: string, text: string): Promise<void> { ok(await from('projects').update({ case_study: text.trim() || null }).eq('id', projectId)); }

/** Skills the person has actually used on Assembly projects: "used in 3 projects". Counts only; never a rating. */
export interface SkillProof { skill: string; projects: number; shipped: number }
export const useSkillEvidence = (userId: string | undefined) => useQuery({ queryKey: ['skill-evidence', userId], enabled: !!userId, retry: 0, staleTime: 5 * 60_000, queryFn: async (): Promise<SkillProof[]> => ((await rpc<any[]>('skill_evidence', { p_user: userId })) ?? []).map((r) => ({ skill: r.skill, projects: Number(r.projects), shipped: Number(r.shipped) })) });
export const evidenceLabel = (e: SkillProof) => `${e.skill} · used in ${e.projects} ${e.projects === 1 ? 'project' : 'projects'}${e.shipped ? ` (${e.shipped} shipped)` : ''}`;
