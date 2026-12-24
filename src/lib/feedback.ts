import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** What people can tell us about. The groups follow the product's own journey, so recurring problems show up as one count. */
export const FEEDBACK_CATEGORIES = [
  { key: 'onboarding', label: 'Getting started' },
  { key: 'discovery', label: 'Finding projects' },
  { key: 'applying', label: 'Applying' },
  { key: 'creating', label: 'Creating a project' },
  { key: 'collaboration', label: 'Working with my team' },
  { key: 'building', label: 'Tasks and sprints' },
  { key: 'messaging', label: 'Messages' },
  { key: 'stopped', label: 'Why I stopped' },
  { key: 'missing', label: 'Something missing' },
  { key: 'other', label: 'Something else' },
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]['key'];

export const FEEDBACK_SEVERITIES = [
  { key: 'minor', label: 'Small thing' },
  { key: 'annoying', label: 'Annoying' },
  { key: 'blocked', label: 'It stopped me' },
] as const;
export type FeedbackSeverity = (typeof FEEDBACK_SEVERITIES)[number]['key'];

export const FEEDBACK_MIN = 10;
export const FEEDBACK_MAX = 1000;

/** The page, without ids: "/workspace/3f2a…" becomes "/workspace/:id", so the log says where without saying whose. */
export function routeLabel(pathname: string): string {
  return pathname.split('?')[0].split('/').map((s) => (/^[0-9a-f-]{8,}$/i.test(s) || /^\d+$/.test(s) || /^[a-z]-[a-z0-9-]{3,}$/i.test(s) ? ':id' : s)).join('/').slice(0, 120) || '/';
}

/** Thrown when the feedback table has not been created on this project yet (the migration has not run). */
export class FeedbackUnavailable extends Error {
  constructor() { super('Feedback isn’t switched on yet.'); this.name = 'FeedbackUnavailable'; }
}

export async function sendFeedback(input: { category: FeedbackCategory; severity: FeedbackSeverity | null; message: string; route: string; contactOk: boolean }): Promise<void> {
  const message = input.message.trim();
  if (message.length < FEEDBACK_MIN) throw new Error(`Please write at least ${FEEDBACK_MIN} characters.`);
  const { error } = await supabase.from('feedback').insert({
    category: input.category, severity: input.severity, message: message.slice(0, FEEDBACK_MAX), route: routeLabel(input.route), contact_ok: input.contactOk,
  });
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205' || /schema cache|does not exist/i.test(error.message ?? '')) throw new FeedbackUnavailable();
    throw toError(error);
  }
}
