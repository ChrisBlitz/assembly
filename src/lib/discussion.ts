import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { newClientId, useLiveChanges, type LiveStatus } from '@/lib/realtime';
import { mergePost } from '@/lib/messageMerge';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { User } from '@/types';

/**
 * Lightweight team communication, for project members only (enforced by Row Level Security):
 * a discussion feed per project (the team chat table from migration 010), comments on tasks and replies to updates (037).
 * "@handle" mentions notify that teammate; the database decides who is on the team.
 */
export const BODY_MAX = 1000;
const POLL = 20_000;   // fallback only: polling runs while the realtime channel is down (see lib/realtime.ts)
const poll = (live: LiveStatus) => (live === 'live' ? false : POLL);

export interface Post { id: string; projectId: string; authorId?: string; body: string; system: boolean; createdAt: string; clientId?: string; status?: 'sending' | 'failed' }
export interface Comment { id: string; parentId: string; projectId: string; authorId?: string; body: string; createdAt: string }

export const discussionKey = (projectId: string) => ['discussion', projectId] as const;
export const taskCommentsKey = (taskId: string) => ['task-comments', taskId] as const;
export const updateRepliesKey = (projectId: string) => ['update-replies', projectId] as const;

const clean = (body: string) => {
  const b = body.trim();
  if (!b) throw new Error('Write something first.');
  if (b.length > BODY_MAX) throw new Error(`Keep it to ${BODY_MAX.toLocaleString()} characters.`);
  return b;
};

const toPost = (r: any): Post => ({ id: r.id, projectId: r.project_id, authorId: r.sender_id ?? undefined, body: r.body, system: r.kind === 'system', createdAt: r.created_at, clientId: r.client_id ?? undefined });
export { mergePost };

/**
 * The project feed, live: new messages and deletions arrive over Realtime (RLS: members only); after a gap it refetches;
 * if the channel is down it falls back to polling. `send` is optimistic and idempotent (client id), with retry.
 */
export function useDiscussion(projectId: string | undefined, enabled = true, meId?: string) {
  const qc = useQueryClient();
  const key = discussionKey(projectId ?? '');
  const set = useCallback((fn: (l: Post[]) => Post[]) => qc.setQueryData<Post[]>(key, (old) => fn(old ?? [])), [qc, projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = useLiveChanges(projectId && enabled ? `discussion:${projectId}` : null, [{ table: 'messages', filter: `project_id=eq.${projectId}` }],
    (c) => { if (c.eventType === 'DELETE') set((l) => l.filter((p) => p.id !== c.old.id)); else set((l) => mergePost(l, toPost(c.new))); },
    () => { void qc.invalidateQueries({ queryKey: key }); });
  const q = useQuery({
    queryKey: key, enabled: !!projectId && enabled, staleTime: 10_000, retry: 0, refetchInterval: enabled ? poll(live) : false,
    queryFn: async (): Promise<Post[]> => {
      const { data, error } = await supabase.from('messages').select('id, project_id, sender_id, kind, body, created_at, client_id').eq('project_id', projectId).order('created_at', { ascending: false }).limit(100);
      if (error) throw toError(error);
      const stored = ((data ?? []) as any[]).map(toPost);
      const unsent = (qc.getQueryData<Post[]>(key) ?? []).filter((p) => p.status && !stored.some((s) => s.clientId === p.clientId));
      return unsent.reduce(mergePost, stored);
    },
  });
  const deliver = useCallback(async (p: Post) => {
    set((l) => mergePost(l, { ...p, status: 'sending' }));
    const { data, error } = await supabase.from('messages').insert({ project_id: projectId, sender_id: meId, body: p.body, client_id: p.clientId }).select('id, project_id, sender_id, kind, body, created_at, client_id').single();
    // A failure stays in the feed as "Not sent · Tap to retry" (no alert, so the text isn't sent twice).
    if (error && error.code !== '23505') { set((l) => mergePost(l, { ...p, status: 'failed' })); return; }
    if (data) set((l) => mergePost(l, { ...toPost(data), status: undefined }));
    else { set((l) => mergePost(l, { ...p, status: undefined })); void q.refetch(); }   // a retry of something that already arrived
  }, [projectId, meId, set]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = useCallback(async (body: string) => {
    if (!projectId || !meId) return;
    const b = clean(body);
    await deliver({ id: `local-${newClientId()}`, clientId: newClientId(), projectId, authorId: meId, body: b, system: false, createdAt: new Date().toISOString(), status: 'sending' });
  }, [projectId, meId, deliver]);
  return { ...q, live, send, retry: deliver };
}
export async function postToDiscussion(projectId: string, meId: string, body: string) {
  const { error } = await supabase.from('messages').insert({ project_id: projectId, sender_id: meId, body: clean(body) });
  if (error) throw toError(error);
}
export async function deletePost(id: string) {
  const { error } = await supabase.from('messages').delete().eq('id', id);
  if (error) throw toError(error);
}

export function useTaskComments(taskId: string | undefined, enabled = true) {
  const qc = useQueryClient();
  const refresh = () => { if (taskId) void qc.invalidateQueries({ queryKey: taskCommentsKey(taskId) }); };
  const live = useLiveChanges(taskId && enabled ? `task-comments:${taskId}` : null, [{ table: 'task_comments', filter: `task_id=eq.${taskId}` }], refresh, refresh);
  return useQuery({
    queryKey: taskCommentsKey(taskId ?? ''), enabled: !!taskId && enabled, staleTime: 10_000, retry: 0, refetchInterval: enabled ? poll(live) : false,
    queryFn: async (): Promise<Comment[]> => {
      const { data, error } = await supabase.from('task_comments').select('id, task_id, project_id, author_id, body, created_at').eq('task_id', taskId).order('created_at', { ascending: true });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ id: r.id, parentId: r.task_id, projectId: r.project_id, authorId: r.author_id ?? undefined, body: r.body, createdAt: r.created_at }));
    },
  });
}
export async function addTaskComment(taskId: string, projectId: string, meId: string, body: string) {
  const { error } = await supabase.from('task_comments').insert({ task_id: taskId, project_id: projectId, author_id: meId, body: clean(body) });
  if (error) throw toError(error);
}
export async function deleteTaskComment(id: string) {
  const { error } = await supabase.from('task_comments').delete().eq('id', id);
  if (error) throw toError(error);
}

/** Every reply on a project's updates, grouped by update (one request for the whole Updates tab). */
export function useUpdateReplies(projectId: string | undefined, enabled = true) {
  const qc = useQueryClient();
  const refresh = () => { if (projectId) void qc.invalidateQueries({ queryKey: updateRepliesKey(projectId) }); };
  useLiveChanges(projectId && enabled ? `update-replies:${projectId}` : null, [{ table: 'update_replies', filter: `project_id=eq.${projectId}` }], refresh, refresh);
  return useQuery({
    queryKey: updateRepliesKey(projectId ?? ''), enabled: !!projectId && enabled, staleTime: 10_000, retry: 0,
    queryFn: async (): Promise<Record<string, Comment[]>> => {
      const { data, error } = await supabase.from('update_replies').select('id, update_id, project_id, author_id, body, created_at').eq('project_id', projectId).order('created_at', { ascending: true });
      if (error) throw toError(error);
      const out: Record<string, Comment[]> = {};
      for (const r of (data ?? []) as any[]) (out[r.update_id] ??= []).push({ id: r.id, parentId: r.update_id, projectId: r.project_id, authorId: r.author_id ?? undefined, body: r.body, createdAt: r.created_at });
      return out;
    },
  });
}
export async function addUpdateReply(updateId: string, projectId: string, meId: string, body: string) {
  const { error } = await supabase.from('update_replies').insert({ update_id: updateId, project_id: projectId, author_id: meId, body: clean(body) });
  if (error) throw toError(error);
}
export async function deleteUpdateReply(id: string) {
  const { error } = await supabase.from('update_replies').delete().eq('id', id);
  if (error) throw toError(error);
}

export function useInvalidateDiscussion() {
  const qc = useQueryClient();
  return (keys: readonly (readonly string[])[]) => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: k })));
}

// ── Mentions ──
/** The "@par" being typed at the end of the text, if any (what to suggest). */
export function mentionQuery(text: string): string | null {
  const m = /(^|[^a-z0-9_.])@([a-z0-9_.]*)$/i.exec(text);
  return m ? m[2].toLowerCase() : null;
}
/** Teammates to suggest for a partial handle (never yourself), best matches first. */
export function mentionSuggestions<T extends Pick<User, 'id' | 'name' | 'handle'>>(q: string, members: T[], meId: string, max = 5): T[] {
  const s = q.toLowerCase();
  return members.filter((u) => u.id !== meId && (u.handle.toLowerCase().startsWith(s) || u.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(s))))
    .sort((a, b) => Number(!a.handle.toLowerCase().startsWith(s)) - Number(!b.handle.toLowerCase().startsWith(s)) || a.name.localeCompare(b.name)).slice(0, max);
}
/** Replace the "@par" being typed with the full handle and a space. */
export const insertMention = (text: string, handle: string) => text.replace(/@([a-z0-9_.]*)$/i, `@${handle} `);
/** Split a message into plain text and the @handles of teammates (to highlight them). Mirrors the database's matching. */
export function splitMentions(body: string, handles: string[]): { text: string; mention: boolean }[] {
  if (!handles.length) return [{ text: body, mention: false }];
  const esc = handles.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(^|[^a-z0-9_.])(@(?:${esc.join('|')}))(?![a-z0-9_])`, 'gi');
  const out: { text: string; mention: boolean }[] = []; let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const start = m.index + m[1].length;
    if (start > last) out.push({ text: body.slice(last, start), mention: false });
    out.push({ text: m[2], mention: true }); last = start + m[2].length;
  }
  if (last < body.length) out.push({ text: body.slice(last), mention: false });
  return out;
}
