import { useQuery } from '@tanstack/react-query';
import type { GithubStatus } from '@/lib/githubAuth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { roleFamily } from '@/lib/roles';
import type { Milestone, Project } from '@/types';
import { colors } from '@/theme';

/**
 * The sprint workspace: starting the sprint, the 4-week checklist, and the weekly Pulse Check.
 * Every rule here is also enforced by the database (migration 027); this file only reads and calls it.
 */

// ───────── The weekly cycle: Sunday 12:00 UTC to the next ─────────
const ANCHOR = Date.UTC(2024, 0, 7, 12, 0, 0);   // a Sunday at noon UTC; the database uses the same one
const WEEK = 7 * 86_400_000;
export const cycleStart = (now: number = Date.now()): number => ANCHOR + Math.floor((now - ANCHOR) / WEEK) * WEEK;
export const cycleEnd = (now: number = Date.now()): number => cycleStart(now) + WEEK;

/** "Closes Sunday 12:00 UTC · in 3 days". */
export function cycleCloses(now: number = Date.now()): string {
  const ms = cycleEnd(now) - now, d = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000);
  const left = d >= 1 ? `in ${d} day${d === 1 ? '' : 's'}` : h >= 1 ? `in ${h} hour${h === 1 ? '' : 's'}` : 'within the hour';
  return `Closes Sunday 12:00 UTC · ${left}`;
}

// ───────── Starting the sprint ─────────
export interface StartCheck { key: 'team'; label: string; ok: boolean }
/** What has to be true before the founder can press Start. The tool links (GitHub, Figma, Discord) are optional. */
export function startChecks(p: Pick<Project, 'team'>): StartCheck[] {
  return [{ key: 'team', label: 'At least one accepted teammate', ok: p.team.length >= 2 }];
}
export const canStart = (p: Parameters<typeof startChecks>[0]) => startChecks(p).every((c) => c.ok);

/** How long the founder proposed the sprint should run: "30-day sprint". Only a proposal until the sprint starts. */
export function plannedDays(p: Pick<Project, 'sprintDays' | 'sprintEndsOn' | 'createdAt'>): number {
  if (p.sprintDays) return p.sprintDays;
  if (p.sprintEndsOn && p.createdAt) {
    const n = Math.round((new Date(`${p.sprintEndsOn.slice(0, 10)}T12:00:00Z`).getTime() - new Date(p.createdAt).setUTCHours(12, 0, 0, 0)) / 86_400_000);
    if (n >= 7 && n <= 30) return n;
  }
  return 30;
}

const rpc = async (name: string, args: Record<string, unknown>) => { const { error } = await supabase.rpc(name, args); if (error) throw toError(error); };
export const startSprint = (projectId: string) => rpc('start_project_sprint', { p_project: projectId });
export const setChecklistItem = (id: string, done: boolean) => rpc('set_checklist_item', { p_id: id, p_done: done });
export const submitCheckin = (projectId: string, kind: CheckinKind, url: string | null, summary: string, help: string | null = null, evidence: { type: EvidenceType; myPart: string } | null = null) =>
  rpc('submit_pulse_checkin', { p_project: projectId, p_status: kind, p_url: url, p_summary: summary, p_help: help, p_evidence_type: evidence?.type ?? null, p_my_part: evidence?.myPart ?? null });
export const reopenRole = (projectId: string, userId: string) => rpc('reopen_role', { p_project: projectId, p_user: userId });
export const reinstateMember = (projectId: string, userId: string) => rpc('reinstate_member', { p_project: projectId, p_user: userId });

// ───────── The Launchpad: where the team actually works ─────────
export interface LaunchLink { key: 'github' | 'figma' | 'chat'; label: string; url: string }
/** Only the tools the team actually uses: a link that was never added is not shown. */
export function launchpadLinks(p: Pick<Project, 'githubUrl' | 'figmaUrl' | 'discordUrl'>): LaunchLink[] {
  const chat = p.discordUrl?.trim() ?? '';
  const all: (Omit<LaunchLink, 'url'> & { url?: string })[] = [
    { key: 'github', label: 'GitHub Repo', url: p.githubUrl?.trim() || undefined },
    { key: 'figma', label: 'Figma', url: p.figmaUrl?.trim() || undefined },
    { key: 'chat', label: /slack\.com/i.test(chat) ? 'Slack' : 'Discord', url: chat || undefined },
  ];
  return all.filter((l): l is LaunchLink => !!l.url);
}

// ───────── Where in the sprint are we ─────────
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00`);

export interface SprintClock { day: number; total: number; left: number; over: boolean; label: string; startsOn: string; endsOn: string }
/** "Day 12 of 30 · 18 days left", or the sprint is over. null until the sprint starts. */
export function sprintClock(p: Pick<Project, 'sprintStartedAt' | 'sprintEndsOn'>, now: Date = new Date()): SprintClock | null {
  if (!p.sprintStartedAt) return null;
  const start = day(iso(new Date(p.sprintStartedAt))), end = p.sprintEndsOn ? day(p.sprintEndsOn) : new Date(start.getTime() + 30 * 86_400_000);
  const total = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000));
  const today = day(iso(now));
  const dayN = Math.round((today.getTime() - start.getTime()) / 86_400_000) + 1;
  const left = Math.round((end.getTime() - today.getTime()) / 86_400_000);
  const over = left < 0;
  return { startsOn: iso(start), endsOn: iso(end), day: Math.min(Math.max(dayN, 1), total), total, left: Math.max(left, 0), over, label: over ? `Sprint ended ${-left} day${left === -1 ? '' : 's'} ago` : left === 0 ? `Day ${Math.min(dayN, total)} of ${total} · ends today` : `Day ${Math.min(dayN, total)} of ${total} · ${left} day${left === 1 ? '' : 's'} left` };
}

// ───────── The checklist, grouped into weeks ─────────
export interface WeekGroup { name: string; items: Milestone[]; done: number; range?: string }
const WEEK_RE = /^Week ([1-4])$/;

const short = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
/** "Nov 8 – Nov 14": the dates of week `n` (1-4) when the sprint runs from `start` to `end`. */
export function weekRange(n: number, startIso: string, endIso: string): string {
  const s = day(startIso), e = day(endIso), span = Math.max(4, Math.round((e.getTime() - s.getTime()) / 86_400_000));
  const from = new Date(s.getTime() + Math.round((span * (n - 1)) / 4) * 86_400_000), to = new Date(s.getTime() + Math.round((span * n) / 4) * 86_400_000);
  return `${short(from)} – ${short(to)}`;
}

/** Week 1-4 first, in order, then anything else the founder or an older project already had, in the order it was written. */
export function weekGroups(p: Pick<Project, 'milestones' | 'sprintStartedAt' | 'sprintEndsOn'>): WeekGroup[] {
  const order: string[] = [], by = new Map<string, Milestone[]>();
  for (const m of p.milestones) { const k = m.phase?.trim() || 'Milestones'; if (!by.has(k)) { by.set(k, []); order.push(k); } by.get(k)!.push(m); }
  const weeks = order.filter((k) => WEEK_RE.test(k)).sort(), others = order.filter((k) => !WEEK_RE.test(k));
  const start = p.sprintStartedAt ? iso(new Date(p.sprintStartedAt)) : null;
  return [...weeks, ...others].map((name) => {
    const items = by.get(name)!, w = name.match(WEEK_RE);
    return { name, items, done: items.filter((i) => i.done).length, range: w && start && p.sprintEndsOn ? weekRange(Number(w[1]), start, p.sprintEndsOn) : undefined };
  });
}
export const checklistProgress = (groups: WeekGroup[]) => { const total = groups.reduce((n, g) => n + g.items.length, 0), done = groups.reduce((n, g) => n + g.done, 0); return { total, done, pct: total ? done / total : 0 }; };

/** Owner-only edits (the checklist is the founder's to shape). */
export async function addChecklistItem(projectId: string, week: string, title: string, position: number, assigneeId?: string | null): Promise<void> {
  const { error } = await supabase.from('milestones').insert({ project_id: projectId, title: title.trim(), target: week, phase: week, done: false, position, ...(assigneeId ? { assignee_id: assigneeId } : {}) });
  if (error) throw toError(error);
}
export async function editChecklistItem(id: string, patch: { title?: string; assigneeId?: string | null }): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.assigneeId !== undefined) row.assignee_id = patch.assigneeId;
  const { error } = await supabase.from('milestones').update(row).eq('id', id);
  if (error) throw toError(error);
}
export async function removeChecklistItem(id: string): Promise<void> {
  const { error } = await supabase.from('milestones').delete().eq('id', id);
  if (error) throw toError(error);
}

// ───────── The Pulse Check ─────────
export type Health = 'active' | 'warning' | 'flagged';
/** The three kinds of weekly update. Only Completed (with a link) counts as a contribution. */
export type CheckinKind = 'completed' | 'in_progress' | 'blocked';
export const CHECKIN_KINDS: Record<CheckinKind, { label: string; short: string; color: string }> = {
  completed: { label: 'Completed', short: 'Completed', color: colors.live },
  in_progress: { label: 'In progress', short: 'In progress', color: colors.idea },
  blocked: { label: 'Blocked', short: 'Blocked', color: colors.idea },
};
/** The database used to call Completed "active". */
export const normalizeKind = (s?: string | null): CheckinKind | undefined => (s === 'active' ? 'completed' : s === 'completed' || s === 'in_progress' || s === 'blocked' ? s : undefined);

export interface PulseMember {
  userId: string; roleTitle: string; isOwner: boolean; joinedAt: string;
  lastCheckinAt?: string; lastStatus?: CheckinKind; lastProofUrl?: string; lastSummary?: string; lastHelp?: string;
  missedStreak: number; checkedInNow: boolean; health: Health; completedCount?: number; checkinCount?: number;
  /** The latest check-in, and (when it is a Completed one) its review. Needs migration 033. */
  lastCheckinId?: string; lastReviewStatus?: ReviewStatus; lastEvidenceType?: EvidenceType; lastMyPart?: string;
  acknowledgedCount?: number; pendingCount?: number; disputedCount?: number;
  /** Whether the signed-in person may review this person's contributions (never their own). */
  canReview?: boolean;
}
export const pulseKey = (projectId: string) => ['pulse-status', projectId] as const;

/** One project's check-in status (the pulse_status function). Shared by the workspace and by "My progress". */
export async function fetchPulse(projectId: string): Promise<PulseMember[]> {
  const { data, error } = await supabase.rpc('pulse_status', { p_project: projectId });
  if (error) throw toError(error);
  return ((data ?? []) as any[]).map((r) => ({
    userId: r.user_id, roleTitle: r.role_title ?? '', isOwner: !!r.is_owner, joinedAt: r.joined_at,
    lastCheckinAt: r.last_checkin_at ?? undefined, lastStatus: normalizeKind(r.last_status), lastProofUrl: r.last_proof_url ?? undefined, lastSummary: r.last_summary ?? undefined, lastHelp: r.last_help ?? undefined, completedCount: r.completed_count ?? undefined, checkinCount: r.checkin_count ?? undefined,
    lastCheckinId: r.last_checkin_id ?? undefined, lastReviewStatus: r.last_review_status ?? undefined, lastEvidenceType: r.last_evidence_type ?? undefined, lastMyPart: r.last_my_part ?? undefined,
    acknowledgedCount: r.acknowledged_count ?? undefined, pendingCount: r.pending_count ?? undefined, disputedCount: r.disputed_count ?? undefined, canReview: !!r.can_review,
    missedStreak: r.missed_streak ?? 0, checkedInNow: !!r.checked_in_now, health: (r.health ?? 'active') as Health,
  }));
}

export function usePulseStatus(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: pulseKey(projectId ?? ''),
    enabled: !!projectId && enabled,
    staleTime: 20_000,
    retry: 0,   // before migration 027 the function doesn't exist; the table then simply stays empty
    queryFn: () => fetchPulse(projectId!),
  });
}

export const HEALTH: Record<Health, { label: string; color: string; hint: string }> = {
  // Based only on whether someone checks in, not on how much they do. A Blocked check-in counts: saying you're stuck is checking in.
  active: { label: 'On track', color: colors.live, hint: 'Checked in every week' },
  warning: { label: 'Needs a nudge', color: colors.idea, hint: 'Missed last Sunday’s check-in' },
  flagged: { label: 'Gone quiet', color: colors.danger, hint: 'No check-in for two weeks: reach out before re-opening the role' },
};

/** The summary a check-in must carry: one sentence-sized line. */
export const SUMMARY_MAX = 200;


// ───────── Contributions: self-reported evidence, reviewed by the team ─────────
/** What kind of link the evidence is. GitHub is one option among several: designers, writers and others share their own kind of work. */
export type EvidenceType = 'github_pr' | 'commit' | 'live_app' | 'figma' | 'document' | 'other';
export const EVIDENCE: Record<EvidenceType, { label: string; placeholder: string }> = {
  github_pr: { label: 'Pull request', placeholder: 'github.com/you/repo/pull/12' },
  commit: { label: 'Commit', placeholder: 'github.com/you/repo/commit/a1b2c3' },
  live_app: { label: 'Live app', placeholder: 'yourapp.vercel.app' },
  figma: { label: 'Figma design', placeholder: 'figma.com/file/…' },
  document: { label: 'Document', placeholder: 'docs.google.com/… or notion.so/…' },
  other: { label: 'Other link', placeholder: 'https://…' },
};
export const EVIDENCE_TYPES = Object.keys(EVIDENCE) as EvidenceType[];
/** A sensible first choice for someone's role: a designer starts on Figma, a product person on a document, an engineer on a pull request. */
export function suggestEvidence(roleTitle: string): EvidenceType {
  switch (roleFamily(roleTitle)) {
    case 'Design': return 'figma';
    case 'Product': return 'document';
    case 'DevOps': return 'live_app';
    case 'Other': return 'other';
    default: return 'github_pr';
  }
}

export type ReviewStatus = 'pending' | 'acknowledged' | 'disputed';
/**
 * The words matter: a contribution is self-reported until a teammate acknowledges it. GitHub pull requests and commits are
 * additionally checked against GitHub by the server (migration 044) when the person has connected GitHub; that verdict
 * is shown beside the review, it doesn't replace it. Other links (Figma, docs, live apps) are only reviewed by teammates.
 */
export const REVIEW: Record<ReviewStatus, { label: string; color: string; hint: string }> = {
  pending: { label: 'Pending review', color: colors.faint, hint: 'Self-reported. Waiting for a teammate to review it.' },
  acknowledged: { label: 'Acknowledged', color: colors.live, hint: 'A teammate looked at the evidence and acknowledged it.' },
  disputed: { label: 'Not accepted', color: colors.idea, hint: 'Reviewed before questions replaced disputes; it does not count.' },
};

export const acknowledgeContribution = (checkinId: string) => rpc('acknowledge_contribution', { p_checkin: checkinId });
/** A reviewer asks a question instead of acknowledging; the contribution stays pending until it is answered and acknowledged. */
export const requestClarification = (checkinId: string, question: string) => rpc('request_clarification', { p_checkin: checkinId, p_question: question });
export const clarifyContribution = (checkinId: string, note: string, url: string | null) => rpc('clarify_contribution', { p_checkin: checkinId, p_note: note, p_url: url });
export const REVIEW_NOTE_MAX = 500;

export type ReviewAction = 'submitted' | 'edited' | 'acknowledged' | 'disputed' | 'clarified' | 'resolved_acknowledged' | 'resolved_upheld' | 'clarification_requested';
export const REVIEW_ACTION: Record<ReviewAction, string> = {
  submitted: 'Submitted', edited: 'Edited before review', acknowledged: 'Acknowledged', disputed: 'Questioned (older review)',
  clarified: 'Answered', resolved_acknowledged: 'Acknowledged after review', resolved_upheld: 'Not accepted (older review)', clarification_requested: 'Asked to clarify',
};
export interface ReviewEvent { id: string; action: ReviewAction; actorId?: string; note?: string; evidenceUrl?: string; createdAt: string }
export function useReviewEvents(checkinId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['contribution-events', checkinId ?? ''], enabled: !!checkinId && enabled, staleTime: 10_000, retry: 0,
    queryFn: async (): Promise<ReviewEvent[]> => {
      const { data, error } = await supabase.from('contribution_events').select('id, action, actor_id, note, evidence_url, created_at').eq('checkin_id', checkinId).order('seq', { ascending: true });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((e) => ({ id: e.id, action: e.action, actorId: e.actor_id ?? undefined, note: e.note ?? undefined, evidenceUrl: e.evidence_url ?? undefined, createdAt: e.created_at }));
    },
  });
}

// ───────── Check-in history ─────────
export interface CheckinRecord {
  id: string; cycleStart: string; kind: CheckinKind; summary: string; proofUrl?: string; help?: string; updatedAt: string; createdAt?: string;
  evidenceType?: EvidenceType; myPart?: string; reviewStatus?: ReviewStatus; reviewedBy?: string; reviewedAt?: string; disputeReason?: string;
  clarification?: string; clarificationUrl?: string; resolution?: 'acknowledged' | 'upheld'; resolvedBy?: string; resolutionNote?: string;
  /** The server's GitHub check (migration 044), when the link was a GitHub PR or commit. */
  githubStatus?: GithubStatus; githubLogin?: string; githubMerged?: boolean; githubCheckedAt?: string;
}
export const historyKey = (projectId: string, userId: string) => ['pulse-history', projectId, userId] as const;
/** One person's check-ins on a project, newest first. The team can read everyone's; a person can always read their own. */
export function useCheckinHistory(projectId: string | undefined, userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: historyKey(projectId ?? '', userId ?? ''), enabled: !!projectId && !!userId && enabled, staleTime: 15_000, retry: 0,
    queryFn: async (): Promise<CheckinRecord[]> => {
      const { data, error } = await supabase.from('pulse_checkins').select('*').eq('project_id', projectId).eq('user_id', userId).order('cycle_start', { ascending: false }).limit(30);
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({
        id: r.id, cycleStart: r.cycle_start, kind: normalizeKind(r.status) ?? 'completed', summary: r.summary ?? '', proofUrl: r.proof_url ?? undefined, help: r.help_needed ?? undefined, updatedAt: r.updated_at, createdAt: r.created_at ?? undefined,
        evidenceType: r.evidence_type ?? undefined, myPart: r.my_part ?? undefined, reviewStatus: r.review_status ?? undefined, reviewedBy: r.reviewed_by ?? undefined, reviewedAt: r.reviewed_at ?? undefined,
        disputeReason: r.dispute_reason ?? undefined, clarification: r.clarification ?? undefined, clarificationUrl: r.clarification_url ?? undefined, resolution: r.resolution ?? undefined, resolvedBy: r.resolved_by ?? undefined, resolutionNote: r.resolution_note ?? undefined,
        githubStatus: r.github_status ?? undefined, githubLogin: r.github_login ?? undefined, githubMerged: r.github_merged ?? undefined, githubCheckedAt: r.github_checked_at ?? undefined,
      }));
    },
  });
}
