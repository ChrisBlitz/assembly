import { useQuery } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Application, ApplicationStage, ApplicationStatus } from '@/types';

/**
 * The owner's view of an application: Applied → Reviewing → Interviewing, then Accepted or Declined.
 * Accepting and declining are the existing atomic functions; stages only describe where an open application is.
 */
export const OPEN_STAGES: { key: ApplicationStage; label: string }[] = [
  { key: 'applied', label: 'Applied' }, { key: 'reviewing', label: 'Reviewing' }, { key: 'interviewing', label: 'Interviewing' },
];
export type PipelineKey = ApplicationStage | 'accepted' | 'declined' | 'expired';

export const pipelineKey = (a: Pick<Application, 'status' | 'stage'>): PipelineKey => (a.status === 'pending' ? a.stage : (a.status as Exclude<ApplicationStatus, 'pending'>));
export const pipelineLabel = (k: PipelineKey) => ({ applied: 'Applied', reviewing: 'Reviewing', interviewing: 'Interviewing', accepted: 'Accepted', declined: 'Declined', expired: 'Expired' }[k]);

export async function setStage(applicationId: string, stage: ApplicationStage): Promise<void> {
  const { error } = await supabase.rpc('set_application_stage', { p_app: applicationId, p_stage: stage });
  if (error) throw toError(error);
}
export async function scheduleIntro(applicationId: string, at: Date | null, note: string): Promise<void> {
  const { error } = await supabase.rpc('schedule_intro', { p_app: applicationId, p_at: at ? at.toISOString() : null, p_note: note });
  if (error) throw toError(error);
}

// ── Private notes (owner only — enforced by the database, not just hidden in the UI) ──
export const noteKey = (applicationId: string) => ['application-note', applicationId] as const;
export function useApplicationNote(applicationId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: noteKey(applicationId ?? ''),
    enabled: !!applicationId && enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('application_notes').select('body').eq('application_id', applicationId!).maybeSingle();
      if (error) throw toError(error);
      return data?.body ?? '';
    },
  });
}
export async function saveNote(applicationId: string, body: string): Promise<void> {
  const text = body.trim();
  const { error } = text
    ? await supabase.from('application_notes').upsert({ application_id: applicationId, body: text.slice(0, 1000), updated_at: new Date().toISOString() })
    : await supabase.from('application_notes').delete().eq('application_id', applicationId);
  if (error) throw toError(error);
}

/** Quick time choices for an intro chat, so scheduling is two taps rather than a date picker. */
export function introSlots(now = new Date()): { label: string; at: Date }[] {
  const at = (days: number, hour: number) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
  const day = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short' });
  const out: { label: string; at: Date }[] = [];
  for (const days of [1, 2, 3, 5]) for (const [h, name] of [[10, 'morning'], [18, 'evening']] as const) {
    const d = at(days, h);
    out.push({ label: `${days === 1 ? 'Tomorrow' : day(d)} ${name}`, at: d });
  }
  return out;
}
export const whenLabel = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// ── The 48-hour answer window ──
export const ANSWER_HOURS = 48;
/** Hours left before an open application expires, or null when it is not on a clock (decided, or an intro chat is still ahead). */
export function hoursToAnswer(a: Pick<Application, 'status' | 'stage' | 'interviewAt' | 'createdAt'>, now: number = Date.now()): number | null {
  if (a.status !== 'pending') return null;
  if (a.stage === 'interviewing' && a.interviewAt && new Date(a.interviewAt).getTime() > now) return null;
  return Math.max(0, ANSWER_HOURS - (now - new Date(a.createdAt).getTime()) / 3_600_000);
}
/** "Expires in 31h", "Expires in under 1h", or "Expiring now". */
export function answerLabel(a: Pick<Application, 'status' | 'stage' | 'interviewAt' | 'createdAt'>, now: number = Date.now()): string | null {
  const h = hoursToAnswer(a, now);
  if (h === null) return null;
  return h <= 0 ? 'Expiring now' : h < 1 ? 'Expires in under 1h' : `Expires in ${Math.floor(h)}h`;
}
