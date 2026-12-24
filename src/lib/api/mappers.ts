import type { Application, Project, UpdateKind, User } from '@/types';
import type { ApplicationRow, ProfileRow, ProjectRow } from '@/types/database';

export const toUser = (r: ProfileRow): User => ({
  id: r.id,
  avatarUrl: r.avatar_url ?? undefined,
  country: r.country ?? undefined,
  timezone: r.timezone ?? undefined,
  languages: r.languages ?? [],
  university: r.university ?? '',
  degree: r.degree ?? '',
  onboarded: r.onboarded_at === undefined ? true : r.onboarded_at !== null,
  name: r.name || r.handle,
  handle: r.handle,
  bio: r.bio,
  hue: r.hue,
  headline: r.headline,
  skills: r.skills,
  interests: r.interests,
  weeklyHours: r.weekly_hours,
  github: r.github ?? undefined,
  communication: r.communication || undefined,
  figma: r.figma || undefined,
  featuredRepos: r.featured_repos?.length ? r.featured_repos : undefined,
  experience: r.experience,
  githubStats: r.github_stats ?? undefined,
  pastProjects: r.past_projects.length
    ? r.past_projects.map((p) => ({ id: p.id, name: p.name, role: p.role, year: p.year, summary: p.summary, tech: p.tech }))
    : undefined,
});

export const toProject = (r: ProjectRow): Project => ({
  id: r.id,
  name: r.name,
  tagline: r.tagline,
  description: r.description,
  category: r.category,
  stage: r.stage,
  techStack: r.tech_stack,
  ownerId: r.owner_id,
  team: [...r.project_members]
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at))
    .map((m) => ({ userId: m.user_id, role: m.role_title, joinedAt: m.joined_at })),
  roles: [...r.project_roles].map((x) => ({
    id: x.id, title: x.title, description: x.description, skills: x.skills,
    hoursPerWeek: x.hours_per_week, filled: x.filled, workMode: x.work_mode ?? 'remote',
  })),
  weeklyHours: r.weekly_hours,
  experience: r.experience,
  githubUrl: r.github_url ?? undefined,
  demoUrl: r.demo_url ?? undefined,
  updates: [...r.project_updates]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((u) => ({ id: u.id, kind: (u.kind === 'blocked' || u.kind === 'shipped' || u.kind === 'learned' ? u.kind : 'progress') as UpdateKind, linkUrl: u.link_url ?? undefined, title: u.title ?? '', body: u.body, authorId: u.author_id ?? undefined, isAnnouncement: u.is_announcement ?? false, createdAt: u.created_at })),
  milestones: [...r.milestones]
    .sort((a, b) => a.position - b.position)
    .map((m) => ({ id: m.id, title: m.title, done: m.done, target: m.target, phase: m.phase || undefined, targetOn: m.target_on ?? undefined, dependsOn: m.depends_on ?? undefined, assigneeId: m.assignee_id ?? undefined, details: m.details ?? undefined, startWeek: m.start_week ?? undefined, endWeek: m.end_week ?? undefined, position: m.position })),
  isRemote: r.is_remote ?? true,
  acceptsInternational: r.accepts_international ?? true,
  communication: r.communication ?? '',
  languages: r.languages ?? ['English'],
  country: r.country ?? undefined,
  recruiting: r.recruiting ?? true,
  coverUrl: r.cover_url ?? undefined,
  screenshots: r.screenshots ?? [],
  demoVideoUrl: r.demo_video_url ?? undefined,
  mvpIn: r.mvp_in ?? '',
  mvpOut: r.mvp_out ?? '',
  figmaUrl: r.figma_url ?? undefined,
  discordUrl: r.discord_url ?? undefined,
  sprintEndsOn: r.sprint_ends_on ?? undefined,
  sprintDays: r.sprint_days ?? undefined,
  roadmapWeeks: r.roadmap_weeks ?? undefined,
  roadmapStartedAt: r.roadmap_started_at ?? undefined,
  sprintNumber: r.sprint_number ?? undefined,
  sprintStartedAt: r.sprint_started_at ?? undefined,
  lifecycle: r.lifecycle ?? 'active',
  dormantSince: r.dormant_since ?? undefined,
  shippedAt: r.shipped_at ?? undefined,
  shippedNote: r.shipped_note ?? undefined,
  shippedBuilt: r.shipped_built ?? undefined,
  location: r.location ?? undefined,
  lastActivityAt: r.last_activity_at,
  lastProgressAt: r.last_progress_at,
  createdAt: r.created_at,
});

export const toApplication = (r: ApplicationRow): Application => ({
  id: r.id,
  projectId: r.project_id,
  roleId: r.role_id,
  applicantId: r.applicant_id,
  message: r.message,
  highlightedSkills: r.highlighted_skills ?? [],
  highlightedWork: r.highlighted_work ?? [],
  status: r.status,
  createdAt: r.created_at,
  stage: r.stage ?? 'applied',
  week1Proposal: r.week1_proposal ?? '',
  stakeAgreedHours: r.stake_agreed_hours ?? undefined,
  contribution: r.contribution ?? undefined,
  interviewAt: r.interview_at ?? undefined,
  interviewNote: r.interview_note || undefined,
});
