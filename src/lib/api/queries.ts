import { isHandleTakenError } from '@/lib/handle';
import type { Application, DecisionStatus, HighlightedWork, PastProject, Project, ProjectInput, UpdateKind, User } from '@/types';
import type { ApplicationRow, ProfileRow, ProjectRow } from '@/types/database';
import { toError } from '@/lib/errors';
import { layoutSprints } from '@/lib/sprintBoard';
import { supabase } from '@/lib/supabase';
import { toApplication, toProject, toUser } from './mappers';

/** Throws a readable Error for any Supabase failure. */
function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw toError(res.error);
  return res.data as T;
}

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('You are signed out.');
  return id;
}

// ───────────────────────────── Reads ─────────────────────────────

/**
 * Supabase returns at most 1,000 rows per request (the API's max-rows). Read in pages so nothing is silently cut off
 * as the community grows: each page is one request, ordered so pages don't overlap.
 */
const PAGE = 1000;
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = unwrap<T[]>(await page(from, from + PAGE - 1) as never) ?? [];
    out.push(...rows);
    if (rows.length < PAGE || from >= 50 * PAGE) return out;
  }
}

export async function fetchProfiles(): Promise<User[]> {
  const rows = await fetchAll<ProfileRow>((a, b) => supabase.from('profiles').select('*, past_projects(*)').order('id').range(a, b) as never);
  return rows.map(toUser);
}

export async function fetchProjects(): Promise<Project[]> {
  const rows = await fetchAll<ProjectRow>((a, b) => supabase
    .from('projects')
    .select('*, project_members(*), project_roles(*), project_updates(*), milestones(*)')
    .order('last_activity_at', { ascending: false }).order('id').range(a, b) as never);
  return rows.map(toProject);
}

export async function fetchApplications(): Promise<Application[]> {
  // Anything the creator has left waiting for 48 hours closes now (the hourly job does the same; this keeps it exact). Before migration 025 this call simply fails, harmlessly.
  await supabase.rpc('expire_stale_applications');
  const res = await supabase.from('applications').select('*').order('created_at', { ascending: false });
  return unwrap<ApplicationRow[]>(res as never).map(toApplication);
}

// ──────────────────────────── Mutations ───────────────────────────

const projectRow = (i: ProjectInput) => ({
  name: i.name,
  tagline: i.tagline,
  description: i.description,
  category: i.category,
  stage: i.stage,
  tech_stack: i.techStack,
  weekly_hours: i.weeklyHours,
  experience: i.experience,
  github_url: i.githubUrl ?? null,
  demo_url: i.demoUrl ?? null,
  location: i.location ?? null,
  is_remote: i.isRemote ?? true,
  accepts_international: i.acceptsInternational ?? true,
  communication: i.communication ?? '',
  languages: i.languages ?? ['English'],
  country: i.country ?? null,
  recruiting: i.recruiting ?? true,
  cover_url: i.coverUrl ?? null,
  // Blueprint fields (migration 024) are only sent when set, so editing and creating keep working before it has run.
  ...(i.mvpIn !== undefined ? { mvp_in: i.mvpIn } : {}),
  ...(i.mvpOut !== undefined ? { mvp_out: i.mvpOut } : {}),
  ...(i.figmaUrl !== undefined ? { figma_url: i.figmaUrl || null } : {}),
  ...(i.discordUrl !== undefined ? { discord_url: i.discordUrl || null } : {}),
  ...(i.sprintEndsOn !== undefined ? { sprint_ends_on: i.sprintEndsOn || null } : {}),
  ...(i.roadmapWeeks !== undefined ? { roadmap_weeks: i.roadmapWeeks || null } : {}),
});

export async function createProject(input: ProjectInput): Promise<{ id: string; name: string; roleCount: number; milestoneCount: number }> {
  const ownerId = await currentUserId();
  const res = await supabase.from('projects').insert({ owner_id: ownerId, ...projectRow(input), ...(input.draft ? { published_at: null } : {}) }).select('id').single();
  const { id } = unwrap<{ id: string }>(res as never);

  if (input.roles.length) {
    const r = await supabase.from('project_roles').insert(
      input.roles.map((x) => ({ project_id: id, title: x.title, description: x.description, skills: x.skills, hours_per_week: x.hoursPerWeek, work_mode: x.workMode })),
    );
    if (r.error) throw toError(r.error);
  }
  if (input.milestones.length) {
    const m = await supabase.from('milestones').insert(
      input.milestones.map((x, i) => ({ project_id: id, title: x.title, target: x.target, done: false, position: i,
        ...(x.details !== undefined ? { details: x.details || null } : {}), ...(x.startWeek ? { start_week: x.startWeek } : {}), ...(x.endWeek ? { end_week: x.endWeek } : {}) })),
    ).select('id, position');
    if (m.error) throw toError(m.error);
    // Starter tasks go into their milestone, unassigned: the founder hands them out once people join.
    const byPos = new Map(((m.data ?? []) as { id: string; position: number }[]).map((r) => [r.position, r.id]));
    // The roadmap is laid out as sprints: each task goes to the sprint its milestone starts in, and every sprint gets a name and a goal.
    // A database without the sprint columns (an older Preview) still gets plain tasks.
    const layout = layoutSprints(input.milestones);
    const sprintOf = (i: number) => layout.find((l) => l.milestoneIndexes.includes(i))?.no;
    const plain = input.milestones.flatMap((x, i) => (x.tasks ?? []).filter((t) => t.trim()).map((t) => ({ project_id: id, title: t.trim().slice(0, 120), milestone_id: byPos.get(i) ?? null, sprint_no: sprintOf(i) ?? 1 })));
    if (plain.length) {
      const t = await supabase.from('tasks').insert(plain);
      if (t.error) { const u = await supabase.from('tasks').insert(plain.map(({ sprint_no: _s, ...r }) => r)); if (u.error) throw toError(u.error); }
    }
    if (layout.length) {
      // Best effort: the plan is still saved if the sprint names cannot be (they can be written again in Plan).
      try { await (supabase as unknown as { from: (t: string) => { upsert: (r: unknown, o: unknown) => PromiseLike<unknown> } }).from('sprint_plans').upsert(layout.map((l) => ({ project_id: id, sprint_no: l.no, name: l.name, objective: l.objective })), { onConflict: 'project_id,sprint_no' }); } catch { /* older database */ }
    }
  }
  return { id, name: input.name, roleCount: input.roles.length, milestoneCount: input.milestones.length };
}

/** Diff-based save: updates what changed, inserts what's new, removes what's gone (never filled roles). */
export async function updateProject(projectId: string, input: ProjectInput): Promise<void> {
  const up = await supabase.from('projects').update(projectRow(input)).eq('id', projectId);
  if (up.error) throw toError(up.error);

  // Roles
  const existingRoles = unwrap<{ id: string; filled: boolean }[]>(
    (await supabase.from('project_roles').select('id, filled').eq('project_id', projectId)) as never,
  );
  const keepRoleIds = new Set(input.roles.map((r) => r.id).filter(Boolean));
  const dropRoles = existingRoles.filter((r) => !keepRoleIds.has(r.id) && !r.filled).map((r) => r.id);
  if (dropRoles.length) {
    const d = await supabase.from('project_roles').delete().in('id', dropRoles);
    if (d.error) throw toError(d.error);
  }
  for (const r of input.roles) {
    const fields = { title: r.title, description: r.description, skills: r.skills, hours_per_week: r.hoursPerWeek, work_mode: r.workMode };
    const res = r.id
      ? await supabase.from('project_roles').update(fields).eq('id', r.id)
      : await supabase.from('project_roles').insert({ project_id: projectId, ...fields });
    if (res.error) throw toError(res.error);
  }

  // Milestones
  const existingMs = unwrap<{ id: string }[]>(
    (await supabase.from('milestones').select('id').eq('project_id', projectId)) as never,
  );
  const keepMs = new Set(input.milestones.map((m) => m.id).filter(Boolean));
  const dropMs = existingMs.filter((m) => !keepMs.has(m.id)).map((m) => m.id);
  if (dropMs.length) {
    const d = await supabase.from('milestones').delete().in('id', dropMs);
    if (d.error) throw toError(d.error);
  }
  for (const [i, m] of input.milestones.entries()) {
    const fields = { title: m.title, target: m.target, done: m.done, position: i };
    const res = m.id
      ? await supabase.from('milestones').update(fields).eq('id', m.id)
      : await supabase.from('milestones').insert({ project_id: projectId, ...fields });
    if (res.error) throw toError(res.error);
  }

  await supabase.from('projects').update({ last_activity_at: new Date().toISOString() }).eq('id', projectId);
}

export async function setMilestoneDone(milestoneId: string, done: boolean): Promise<void> {
  const { error } = await supabase.from('milestones').update({ done }).eq('id', milestoneId);
  if (error) throw toError(error);
}

export async function deleteProject(projectId: string): Promise<void> {
  const { error } = await supabase.from('projects').delete().eq('id', projectId);
  if (error) throw toError(error);
}

export interface ApplyInput {
  projectId: string;
  roleId: string;
  message: string;
  /** What they can bring, in their words (optional). */
  contribution?: string;
  skills: string[];
  work: HighlightedWork[];
  /** One thing they'd finish in their first week, and the weekly hours they can honestly give (1–80). */
  week1Proposal: string;
  stakeHours: number;
  /** Where they found the project (measures recommendations): discover, search, home… or direct. */
  source?: string;
  sourceRank?: number;
}

export async function applyToRole(input: ApplyInput): Promise<void> {
  const applicantId = await currentUserId();
  // An expired application would block a fresh one (one application per role) — clear it first.
  await supabase.from('applications').delete().eq('role_id', input.roleId).eq('applicant_id', applicantId).eq('status', 'expired');
  const { error } = await supabase.from('applications').insert({
    project_id: input.projectId,
    role_id: input.roleId,
    applicant_id: applicantId,
    message: input.message,
    contribution: input.contribution ?? '',
    highlighted_skills: input.skills,
    highlighted_work: input.work,
    week1_proposal: input.week1Proposal.trim(),
    stake_agreed_hours: input.stakeHours,
    ...(input.source ? { source: input.source, source_rank: input.sourceRank ?? null } : {}),
  });
  if (error) throw error.code === '23505' ? new Error('You already applied to this role.') : toError(error);
}

export async function withdrawApplication(applicationId: string): Promise<void> {
  const { error } = await supabase.from('applications').delete().eq('id', applicationId);
  if (error) throw toError(error);
}

export async function decideApplication(applicationId: string, status: DecisionStatus): Promise<void> {
  const { error } = await supabase.rpc('decide_application', { app_id: applicationId, new_status: status });
  if (error) throw toError(error);
}

export async function postUpdate(projectId: string, content: string, kind: UpdateKind = 'progress', linkUrl?: string, isAnnouncement = false): Promise<void> {
  const authorId = await currentUserId();
  const body = content.trim();
  if (!body) throw new Error('Write something first.');
  const { error } = await supabase.from('project_updates').insert({
    project_id: projectId, author_id: authorId, body, kind, link_url: linkUrl?.trim() || null, is_announcement: isAnnouncement,
  });
  if (error) throw toError(error);
}

export async function deleteUpdate(updateId: string): Promise<void> {
  const { error } = await supabase.from('project_updates').delete().eq('id', updateId);
  if (error) throw toError(error);
}

export async function updateProfile(patch: Partial<User>): Promise<void> {
  const id = await currentUserId();
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.handle !== undefined) row.handle = patch.handle;
  if (patch.headline !== undefined) row.headline = patch.headline;
  if (patch.bio !== undefined) row.bio = patch.bio;
  if (patch.weeklyHours !== undefined) row.weekly_hours = patch.weeklyHours;
  if (patch.skills !== undefined) row.skills = patch.skills;
  if (patch.interests !== undefined) row.interests = patch.interests;
  if (patch.experience !== undefined) row.experience = patch.experience;
  if (patch.country !== undefined) row.country = patch.country || null;
  if (patch.timezone !== undefined) row.timezone = patch.timezone || null;
  if (patch.languages !== undefined) row.languages = patch.languages;
  if (patch.university !== undefined) row.university = patch.university;
  if (patch.degree !== undefined) row.degree = patch.degree;
  if ('avatarUrl' in patch) row.avatar_url = patch.avatarUrl ?? null;
  if (patch.onboarded) row.onboarded_at = new Date().toISOString();
  if (patch.hue !== undefined) row.hue = patch.hue;
  if ('github' in patch) row.github = patch.github ?? null;
  if ('communication' in patch) row.communication = patch.communication ?? '';
  if ('figma' in patch) row.figma = patch.figma?.trim() || null;
  if (patch.publicProfile !== undefined) row.public_profile = patch.publicProfile;
  if (patch.passportVisible !== undefined) row.passport_visible = patch.passportVisible;
  if (patch.featuredRepos !== undefined) row.featured_repos = patch.featuredRepos.slice(0, 3);
  const { error } = await supabase.from('profiles').update(row).eq('id', id);
  if (error && isHandleTakenError(error)) throw new Error('That handle is already taken. Try another.');
  if (error) throw toError(error);
}

export type PastProjectInput = Omit<PastProject, 'id'>;

export async function addPastProject(input: PastProjectInput): Promise<void> {
  const user_id = await currentUserId();
  const { error } = await supabase.from('past_projects').insert({ user_id, ...input });
  if (error) throw toError(error);
}

export async function updatePastProject(id: string, input: PastProjectInput): Promise<void> {
  const { error } = await supabase.from('past_projects').update(input).eq('id', id);
  if (error) throw toError(error);
}

export async function deletePastProject(id: string): Promise<void> {
  const { error } = await supabase.from('past_projects').delete().eq('id', id);
  if (error) throw toError(error);
}

// ─────────────────────────── Profile picture ───────────────────────────

const AVATAR_BUCKET = 'avatars';
const pathFromUrl = (url: string | null | undefined) => url?.split(`/${AVATAR_BUCKET}/`)[1] ?? null;

/** Uploads a local image (already resized) and points the profile at it. */
export async function uploadAvatar(localUri: string): Promise<string> {
  const uid = await currentUserId();
  const prev = await supabase.from('profiles').select('avatar_url').eq('id', uid).single();

  const bytes = await (await fetch(localUri)).arrayBuffer();
  const path = `${uid}/${Date.now()}.jpg`; // unique name → no stale CDN/image caches
  const up = await supabase.storage.from(AVATAR_BUCKET).upload(path, bytes, { contentType: 'image/jpeg' });
  if (up.error) throw toError(up.error);

  const url = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
  const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', uid);
  if (error) throw toError(error);

  const old = pathFromUrl(prev.data?.avatar_url);
  if (old) await supabase.storage.from(AVATAR_BUCKET).remove([old]); // best-effort cleanup
  return url;
}

export async function removeAvatar(): Promise<void> {
  const uid = await currentUserId();
  const prev = await supabase.from('profiles').select('avatar_url').eq('id', uid).single();
  const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', uid);
  if (error) throw toError(error);
  const old = pathFromUrl(prev.data?.avatar_url);
  if (old) await supabase.storage.from(AVATAR_BUCKET).remove([old]);
}

// ───────────────────── Trust, ownership & team changes (RPC) ─────────────────────

async function rpc(name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(name, args);
  if (error) throw toError(error);
}

export const vouchFor = (projectId: string, voucheeId: string, skills: string[], comment: string) =>
  rpc('vouch_for', { p_project: projectId, p_vouchee: voucheeId, p_skills: skills, p_comment: comment });
export const requestOwnership = (projectId: string) => rpc('request_ownership', { p_project: projectId });
export const respondOwnershipClaim = (claimId: string, approve: boolean) => rpc('respond_ownership_claim', { p_claim: claimId, p_approve: approve });
export const transferProject = (projectId: string, newOwnerId: string) => rpc('transfer_project', { p_project: projectId, p_new_owner: newOwnerId });
export const leaveProject = (projectId: string) => rpc('leave_project', { p_project: projectId });
export const removeMember = (projectId: string, userId: string) => rpc('remove_member', { p_project: projectId, p_user: userId });
/** Owner only (the existing projects policy). The database accepts https links only. */
export async function setProjectVideo(projectId: string, url: string | null): Promise<void> {
  const { error } = await supabase.from('projects').update({ demo_video_url: url }).eq('id', projectId);
  if (error) throw toError(error);
}
export const confirmContribution = (contributionId: string) => rpc('confirm_contribution', { p_contribution: contributionId });
export const setContributionSummary = (projectId: string, summary: string) => rpc('set_contribution_summary', { p_project: projectId, p_summary: summary });
export const setProjectScreenshots = (projectId: string, urls: string[]) => rpc('set_project_screenshots', { p_project: projectId, p_urls: urls });
/** Owner only (the existing projects policy). */
export async function setProjectDemoUrl(projectId: string, url: string): Promise<void> {
  const { error } = await supabase.from('projects').update({ demo_url: url }).eq('id', projectId);
  if (error) throw toError(error);
}
export const shipProject = (projectId: string, note: string, built?: string) => rpc('ship_project', { p_project: projectId, p_note: note, p_built: built?.trim() || null });
/** The founder refines the public showcase after shipping. */
export const updateShowcase = (projectId: string, note: string, built: string) => rpc('update_showcase', { p_project: projectId, p_note: note, p_built: built.trim() || null });

export async function setRecruiting(projectId: string, recruiting: boolean): Promise<void> {
  const { error } = await supabase.from('projects').update({ recruiting, last_activity_at: new Date().toISOString() }).eq('id', projectId);
  if (error) throw toError(error);
}

/** Publish a draft: it becomes visible and open to applications (the database sets the time). */
export async function publishProject(projectId: string): Promise<void> {
  const { error } = await supabase.from('projects').update({ published_at: new Date().toISOString(), last_activity_at: new Date().toISOString() }).eq('id', projectId);
  if (error) throw toError(error);
}

/** Archive (or bring back) a project: hidden from Discover and closed to applications, but kept for the team's record. */
export async function setArchived(projectId: string, archived: boolean): Promise<void> {
  const { error } = await supabase.from('projects').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', projectId);
  if (error) throw toError(error);
}

/** The founder of a shipped project makes its showcase public (anyone with the link) or private again. */
export async function setPublicShowcase(projectId: string, on: boolean): Promise<void> {
  const { error } = await supabase.from('projects').update({ public_showcase: on }).eq('id', projectId);
  if (error) throw toError(error);
}

/** The founder renames a teammate's role on the team (the database allows only the owner). */
export async function setMemberRoleTitle(projectId: string, userId: string, title: string): Promise<void> {
  const t = title.trim();
  if (t.length < 2 || t.length > 40) throw new Error('A role title needs 2 to 40 characters.');
  const { data, error } = await supabase.from('project_members').update({ role_title: t }).eq('project_id', projectId).eq('user_id', userId).select('user_id');
  if (error) throw toError(error);
  if (!data?.length) throw new Error('Only the founder can change role titles.');
}

export async function setProjectCover(projectId: string, coverUrl: string | null): Promise<void> {
  const { error } = await supabase.from('projects').update({ cover_url: coverUrl }).eq('id', projectId);
  if (error) throw toError(error);
}
