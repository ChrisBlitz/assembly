import { CATEGORIES } from '@/lib/categories';
import type { MilestoneDraft } from '@/lib/roadmapPlan';
import type { Category, ExperienceLevel, Stage } from '@/types';

/**
 * Project Studio keeps an unfinished project on THIS device only (AsyncStorage / the browser's local storage).
 * It is never sent to the server and is never a published project. The key includes the signed-in user's id, so a shared
 * device never shows one person's idea to another. A draft that cannot be read, or is from another version, is dropped.
 */
export const STUDIO_DRAFT_VERSION = 1;
export const studioDraftKey = (userId: string) => `studio-draft:v${STUDIO_DRAFT_VERSION}:${userId}`;

export interface StudioDraft {
  v: number; at: number; step: number; maxStep: number;
  title: string; pitch: string; category: Category | null; description: string; mvpIn: string; mvpOut: string;
  sprintDays: number; links: { github: string; figma: string; discord: string }; stage: Stage;
  roles: string[]; roleInfo: Record<string, { hours: number; description: string; skills: string }>;
  collab: { isRemote: boolean; acceptsInternational: boolean; communication: string; languages: string[]; country: string | null };
  roadmapWeeks: number; drafts: MilestoneDraft[]; roadmapTouched: boolean; tech: string[]; projHours: number; level: ExperienceLevel; templateId: string | null;
}

const str = (v: unknown, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
const strs = (v: unknown, n = 40) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 80)).slice(0, n) : []);

/** Turn stored text back into a draft, or null when it is unreadable, empty or from another version. Never throws. */
export function parseStudioDraft(raw: string | null | undefined): StudioDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Record<string, any>;
    if (!d || typeof d !== 'object' || d.v !== STUDIO_DRAFT_VERSION) return null;
    const roles = strs(d.roles, 4);
    const info: StudioDraft['roleInfo'] = {};
    for (const r of roles) { const i = d.roleInfo?.[r]; info[r] = { hours: num(i?.hours, 1, 40, 5), description: str(i?.description, 240), skills: str(i?.skills, 300) }; }
    const ms: MilestoneDraft[] = Array.isArray(d.drafts) ? d.drafts.slice(0, 12).filter((m: any) => m && typeof m === 'object').map((m: any, i: number) => ({
      key: str(m.key, 40) || `m${i}`, title: str(m.title, 120), details: str(m.details, 600), startWeek: num(m.startWeek, 1, 104, 1), endWeek: num(m.endWeek, 1, 104, 1), tasks: strs(m.tasks, 12),
    })) : [];
    const c = d.collab ?? {};
    const level = (['Beginner', 'Intermediate', 'Advanced', 'Any'] as const).find((x) => x === d.level) ?? 'Any';
    const stage = (['idea', 'building', 'live'] as const).find((x) => x === d.stage) ?? 'idea';
    const out: StudioDraft = {
      v: STUDIO_DRAFT_VERSION, at: num(d.at, 0, Number.MAX_SAFE_INTEGER, Date.now()), step: num(d.step, 0, 4, 0), maxStep: num(d.maxStep, 0, 4, 0),
      title: str(d.title, 60), pitch: str(d.pitch, 140), category: CATEGORIES.find((x) => x === d.category) ?? null, description: str(d.description, 2400), mvpIn: str(d.mvpIn, 600), mvpOut: str(d.mvpOut, 600),
      sprintDays: num(d.sprintDays, 7, 30, 30), links: { github: str(d.links?.github, 300), figma: str(d.links?.figma, 300), discord: str(d.links?.discord, 300) }, stage,
      roles, roleInfo: info,
      collab: { isRemote: c.isRemote !== false, acceptsInternational: c.acceptsInternational !== false, communication: str(c.communication, 60), languages: strs(c.languages, 12), country: typeof c.country === 'string' && c.country ? c.country.slice(0, 80) : null },
      roadmapWeeks: num(d.roadmapWeeks, 1, 104, 8), drafts: ms, roadmapTouched: d.roadmapTouched === true, tech: strs(d.tech, 20), projHours: num(d.projHours, 1, 80, 8), level,
      templateId: typeof d.templateId === 'string' ? d.templateId.slice(0, 60) : null,
    };
    return hasContent(out) ? out : null;
  } catch { return null; }
}

/** A draft worth keeping: the person has typed or chosen something. */
export const hasContent = (d: Pick<StudioDraft, 'title' | 'pitch' | 'description' | 'mvpIn' | 'mvpOut' | 'roles' | 'category' | 'templateId'>) =>
  !!(d.title.trim() || d.pitch.trim() || d.description.trim() || d.mvpIn.trim() || d.mvpOut.trim() || d.roles.length || d.category || d.templateId);
