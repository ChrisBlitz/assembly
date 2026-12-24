import { useSyncExternalStore } from 'react';
import { momentum } from '@/lib/momentum';
import { roleFamily } from '@/lib/roles';
import type { Category, ExperienceLevel, Project, Role, Stage } from '@/types';

/**
 * Explore's search + filters live in a tiny module-level store, so they survive tab
 * switches and navigating into a project and back (but reset when the app restarts
 * or the user signs out).
 */
export type TimeKey = 'light' | 'medium' | 'heavy';
export const TIMES: { key: TimeKey; label: string; test: (h: number) => boolean }[] = [
  { key: 'light', label: 'Up to 5h / week', test: (h) => h <= 5 },
  { key: 'medium', label: '6–10h / week', test: (h) => h > 5 && h <= 10 },
  { key: 'heavy', label: '10h+ / week', test: (h) => h > 10 },
];

export interface ExploreFilters {
  query: string;
  categories: Category[];
  stages: Stage[];
  /** Projects using any of these technologies. */
  techs: string[];
  /** Projects with an open role in any of these families (Frontend, Backend, Design…) or with exactly this title. */
  roles: string[];
  /** Only projects with an open role that uses one of my skills. */
  needsMySkills: boolean;
  time: TimeKey | null;
  openOnly: boolean;
  /** Hide quiet projects. */
  activeOnly: boolean;
  /** Dormant projects are hidden unless this is on. */
  showDormant: boolean;
  /** Remote-friendly projects only. */
  remote: boolean;
  /** Projects that accept international applicants. */
  international: boolean;
  country: string | null;
  experience: ExperienceLevel | null;
  /** Same country as me. */
  nearMe: boolean;
  sort: 'for-you' | 'new' | 'trending';
  recent: string[];
}

const DEFAULTS: ExploreFilters = { query: '', categories: [], stages: [], techs: [], roles: [], needsMySkills: false, time: null, openOnly: false, activeOnly: false, showDormant: false, remote: false, international: false, country: null, experience: null, nearMe: false, sort: 'for-you', recent: [] };

let state: ExploreFilters = DEFAULTS;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function setFilters(patch: Partial<ExploreFilters>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
/** Clears search + filters but keeps the user's sort choice and recent searches. */
export const clearFilters = () => setFilters({ query: '', categories: [], stages: [], techs: [], roles: [], needsMySkills: false, time: null, openOnly: false, activeOnly: false, showDormant: false, remote: false, international: false, country: null, experience: null, nearMe: false });
export const resetAllFilters = () => { state = DEFAULTS; listeners.forEach((l) => l()); };

export const useExploreFilters = () => useSyncExternalStore(subscribe, () => state, () => state);

export const activeFilterCount = (f: ExploreFilters) =>
  f.categories.length + f.stages.length + f.techs.length + f.roles.length + (f.needsMySkills ? 1 : 0) + (f.time ? 1 : 0) + (f.openOnly ? 1 : 0) + (f.activeOnly ? 1 : 0) + (f.showDormant ? 1 : 0) + (f.remote ? 1 : 0) + (f.international ? 1 : 0) + (f.country ? 1 : 0) + (f.experience ? 1 : 0) + (f.nearMe ? 1 : 0);

export const rememberSearch = (q: string) => {
  const t = q.trim();
  if (t.length < 2) return;
  setFilters({ recent: [t, ...state.recent.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 5) });
};

/** Hours a seat asks for each week: the role's own figure, else the project's. The card shows this same number. */
export const seatHours = (r: Role, p: Project) => r.hoursPerWeek || p.weeklyHours;

/**
 * The open roles of this project that satisfy every seat-level filter at once (role, needs my skills, time).
 * With none of those filters on, that is simply every open role. The card shows one of these, never a role that was filtered out.
 */
export function matchingRoles(p: Project, f: ExploreFilters, mySkills: string[] = [], skip?: 'time'): Role[] {
  const low = (s: string) => s.toLowerCase();
  const mine = new Set(mySkills.map(low));
  const time = skip === 'time' ? undefined : TIMES.find((t) => t.key === f.time);
  return p.roles.filter((r) => !r.filled
    && (!f.roles.length || f.roles.some((x) => low(x) === low(roleFamily(r.title, r.skills)) || low(x) === low(r.title)))
    && (!f.needsMySkills || r.skills.some((s) => mine.has(low(s))))
    && (!time || time.test(seatHours(r, p))));
}

/** Facet filters only (no text search). `skip` lets a facet ignore itself when counting options. */
export function matchesFilters(p: Project, f: ExploreFilters, skip?: 'category' | 'stage' | 'time', myCountry?: string, mySkills?: string[]): boolean {
  if (skip !== 'category' && f.categories.length && !f.categories.includes(p.category)) return false;
  if (skip !== 'stage' && f.stages.length && !f.stages.includes(p.stage)) return false;
  if (!f.showDormant && p.lifecycle === 'dormant') return false; // auto-demoted: out of the feed unless asked for
  if (f.openOnly && !p.roles.some((r) => !r.filled)) return false;
  if (f.activeOnly && momentum(p).level === 'quiet') return false;
  if (f.remote && !p.isRemote) return false;
  if (f.international && !p.acceptsInternational) return false;
  if (f.country && p.country !== f.country) return false;
  if (f.experience && p.experience !== 'Any' && p.experience !== f.experience) return false;
  const low = (s: string) => s.toLowerCase();
  if (f.techs.length && !p.techStack.some((t) => f.techs.some((x) => low(x) === low(t)))) return false;
  // Role, "needs my skills" and time are about ONE seat, so a single open role has to satisfy all of them together.
  // (Checking each on its own let a project with a Design seat and a separate Frontend seat pass "Design", then show the Frontend seat.)
  if (f.roles.length || f.needsMySkills || (skip !== 'time' && f.time)) {
    if (!matchingRoles(p, f, mySkills, skip === 'time' ? 'time' : undefined).length) {
      // Time alone also applies to a project with no open seat (All projects): its own weekly hours.
      const timeOnly = !f.roles.length && !f.needsMySkills && !p.roles.some((r) => !r.filled);
      if (!(timeOnly && f.time && TIMES.find((t) => t.key === f.time)!.test(p.weeklyHours))) return false;
    }
  }
  if (f.nearMe && (!myCountry || p.country !== myCountry)) return false;
  return true;
}
