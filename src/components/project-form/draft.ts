import { httpsLink } from '@/lib/blueprint';
import type { Application, Category, ExperienceLevel, Project, ProjectInput, Stage, WorkMode } from '@/types';

export interface RoleDraft {
  key: string;
  id?: string;
  title: string;
  description: string;
  /** Comma separated while editing. */
  skills: string;
  hours: number;
  workMode: WorkMode;
  /** Locked roles (filled, or with applicants) can't be removed. */
  filled?: boolean;
  applicants?: number;
}

export interface MilestoneDraft { key: string; id?: string; title: string; target: string; done: boolean }

export interface ProjectDraft {
  name: string;
  tagline: string;
  description: string;
  category: Category | null;
  stage: Stage;
  stack: string[];
  roles: RoleDraft[];
  milestones: MilestoneDraft[];
  weeklyHours: number;
  experience: ExperienceLevel;
  /** Where on-site work happens. */
  location: string;
  isRemote: boolean;
  acceptsInternational: boolean;
  communication: string;
  languages: string[];
  country: string | null;
  recruiting: boolean;
  coverUrl: string | null;
  github: string;
  demo: string;
  mvpIn: string;
  mvpOut: string;
  figma: string;
  discord: string;
  /** YYYY-MM-DD, or '' when none was set. */
  sprintEndsOn: string;
  createdAt: string;
}

export type Section = 'basics' | 'stack' | 'team' | 'links';
export const SECTIONS: { key: Section; label: string; title: string }[] = [
  { key: 'basics', label: 'Basics', title: 'Start with the basics' },
  { key: 'stack', label: 'Stack', title: 'What will you build with?' },
  { key: 'team', label: 'Team', title: 'Who do you need?' },
  { key: 'links', label: 'Links', title: 'Almost there' },
];

export const MAX_ROLES = 4;
export const MAX_MILESTONES = 8;
let counter = 0;
export const newKey = () => `k${Date.now().toString(36)}${++counter}`;

export const emptyRole = (title = ''): RoleDraft => ({ key: newKey(), title, description: '', skills: '', hours: 5, workMode: 'remote' });
export const emptyMilestone = (): MilestoneDraft => ({ key: newKey(), title: '', target: '', done: false });

export const emptyDraft = (): ProjectDraft => ({
  name: '', tagline: '', description: '', category: null, stage: 'idea', stack: [],
  roles: [emptyRole()], milestones: [], weeklyHours: 8, experience: 'Any', location: '', isRemote: true, acceptsInternational: true, communication: '', languages: ['English'], country: null, recruiting: true, coverUrl: null, github: '', demo: '', mvpIn: '', mvpOut: '', figma: '', discord: '', sprintEndsOn: '', createdAt: new Date().toISOString(),
});

const URL_RE = /^https?:\/\/[^\s/$.?#][^\s/]*\.[^\s/]{2,}(\/\S*)?$/i;
/** Accepts "github.com/me/repo" and upgrades it to a full https URL. */
export const normalizeUrl = (v: string) => {
  const t = v.trim();
  return t && !/^https?:\/\//i.test(t) ? `https://${t}` : t;
};
const splitSkills = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8);

/** Validation for one section. Keys: field names, `role:<key>`, `milestone:<key>`. */
export function validate(section: Section, d: ProjectDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (section === 'basics') {
    const name = d.name.trim();
    if (name.length < 2) e.name = 'Give your project a name (at least 2 characters).';
    else if (!/[a-z0-9]/i.test(name)) e.name = 'The name needs at least one letter or number.';
    const tl = d.tagline.trim().length;
    if (tl < 8) e.tagline = `Add a one-line pitch — ${8 - tl} more character${8 - tl === 1 ? '' : 's'} needed.`;
    const dl = d.description.trim().length;
    if (dl < 40) e.description = `Tell people a bit more — ${40 - dl} more character${40 - dl === 1 ? '' : 's'} needed.`;
    if (!d.category) e.category = 'Pick the category that fits best.';
  }
  if (section === 'stack') {
    if (d.stack.length === 0) e.stack = 'Add at least one technology (type it and press return).';
    else if (d.stack.length > 12) e.stack = 'Keep it to 12 technologies or fewer.';
  }
  if (section === 'team') {
    const used = d.roles.filter((r) => r.title.trim());
    if (used.length === 0) e.roles = 'Add at least one role you need.';
    const seen = new Set<string>();
    for (const r of d.roles) {
      const t = r.title.trim();
      if (!t) { if (d.roles.length > 1 || used.length === 0) e[`role:${r.key}`] = 'Name this role or remove it.'; continue; }
      if (t.length < 3) e[`role:${r.key}`] = 'Use at least 3 characters.';
      else if (seen.has(t.toLowerCase())) e[`role:${r.key}`] = 'Another role already has this title.';
      seen.add(t.toLowerCase());
    }
    if (d.roles.some((r) => r.title.trim() && r.workMode !== 'remote') && !d.location.trim()) {
      e.location = 'On-site and hybrid roles need a location — add the city or lab.';
    }
    for (const m of d.milestones) {
      if (!m.title.trim()) e[`milestone:${m.key}`] = 'Give this milestone a title or remove it.';
    }
  }
  if (section === 'links') {
    if (d.github.trim()) {
      const g = normalizeUrl(d.github);
      if (!URL_RE.test(g)) e.github = 'That doesn’t look like a valid link.';
      else if (!/github\.com/i.test(g)) e.github = 'Use a github.com link.';
    }
    if (d.demo.trim() && !URL_RE.test(normalizeUrl(d.demo))) e.demo = 'That doesn’t look like a valid link.';
    if (d.figma.trim() && !httpsLink(d.figma)) e.figma = 'That doesn’t look like a valid Figma link.';
    if (d.discord.trim() && !httpsLink(d.discord)) e.discord = 'That doesn’t look like a valid Discord or Slack link.';
  }
  return e;
}

export const validateAll = (d: ProjectDraft) =>
  SECTIONS.reduce<Record<string, string>>((acc, s) => ({ ...acc, ...validate(s.key, d) }), {});

export function toInput(d: ProjectDraft): ProjectInput {
  return {
    name: d.name.trim(),
    tagline: d.tagline.trim(),
    description: d.description.trim(),
    category: d.category!,
    stage: d.stage,
    techStack: d.stack,
    weeklyHours: d.weeklyHours,
    experience: d.experience,
    location: d.location.trim() || undefined,
    isRemote: d.isRemote,
    acceptsInternational: d.acceptsInternational,
    communication: d.communication,
    languages: d.languages.length ? d.languages : ['English'],
    country: d.country ?? undefined,
    recruiting: d.recruiting,
    coverUrl: d.coverUrl ?? undefined,
    githubUrl: d.github.trim() ? normalizeUrl(d.github) : undefined,
    demoUrl: d.demo.trim() ? normalizeUrl(d.demo) : undefined,
    mvpIn: d.mvpIn.trim(), mvpOut: d.mvpOut.trim(),
    figmaUrl: d.figma.trim() ? httpsLink(d.figma) ?? undefined : '',
    discordUrl: d.discord.trim() ? httpsLink(d.discord) ?? undefined : '',
    sprintEndsOn: d.sprintEndsOn,
    roles: d.roles.filter((r) => r.title.trim()).map((r) => ({
      id: r.id, workMode: r.workMode, title: r.title.trim(), description: r.description.trim(), skills: splitSkills(r.skills), hoursPerWeek: r.hours,
    })),
    milestones: d.milestones.filter((m) => m.title.trim()).map((m) => ({
      id: m.id, title: m.title.trim(), target: m.target.trim(), done: m.done,
    })),
  };
}

/** Build an editable draft from a saved project. */
export function fromProject(p: Project, apps: Application[]): ProjectDraft {
  return {
    name: p.name, tagline: p.tagline, description: p.description, category: p.category, stage: p.stage,
    stack: p.techStack, weeklyHours: p.weeklyHours, experience: p.experience,
    location: p.location ?? '', isRemote: p.isRemote, acceptsInternational: p.acceptsInternational, communication: p.communication,
    languages: p.languages, country: p.country ?? null, recruiting: p.recruiting, coverUrl: p.coverUrl ?? null,
    github: p.githubUrl ?? '', demo: p.demoUrl ?? '',
    mvpIn: p.mvpIn ?? '', mvpOut: p.mvpOut ?? '', figma: p.figmaUrl ?? '', discord: p.discordUrl ?? '', sprintEndsOn: p.sprintEndsOn ?? '', createdAt: p.createdAt,
    roles: p.roles.map((r) => ({
      key: r.id, id: r.id, title: r.title, description: r.description, skills: r.skills.join(', '),
      hours: r.hoursPerWeek, workMode: r.workMode, filled: r.filled, applicants: apps.filter((a) => a.roleId === r.id).length,
    })),
    milestones: p.milestones.map((m) => ({ key: m.id, id: m.id, title: m.title, target: m.target, done: m.done })),
  };
}

export const SUGGESTED_ROLES = ['Frontend engineer', 'Backend engineer', 'Mobile developer', 'Product designer', 'ML engineer', 'Product manager'];
