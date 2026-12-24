import { supabase } from '@/lib/supabase';
import type { MilestoneDraft } from '@/lib/roadmapPlan';

// The plan shape the `copilot` Edge Function returns. Mirrors supabase/functions/_shared/copilotPlan.ts (the server owns the rules;
// tests/unit/copilot_client.test.ts fails if these copies drift apart).
export interface PlanTask { title: string; done_when: string }
export interface PlanMilestone { title: string; goal: string; start_week: number; end_week: number; tasks: PlanTask[] }
export interface PlanRole { title: string; skills: string[]; hours_per_week: number; why: string }
export interface Plan { problem_and_solution: string; in_v1: string[]; out_of_scope: string[]; roadmap_weeks: number; milestones: PlanMilestone[]; roles: PlanRole[]; risks: string[]; first_week: string[] }

/** "- a\n- b", capped to the form's 600 characters without cutting an item in half. */
export function bulletList(items: string[], max = 600): string {
  let out = '';
  for (const it of items) { const line = `${out ? '\n' : ''}- ${it}`; if ((out + line).length > max) break; out += line; }
  return out;
}

/** What the Create page sends to the Copilot (the server caps and checks every field again). */
export interface CopilotRequest {
  mode: 'draft' | 'revise'; name: string; pitch: string; category: string; idea: string; tech?: string[];
  audience?: string; weeks?: number; hoursPerWeek?: number; skills?: string[]; previous?: Plan; change?: string;
}
export type CopilotResult = { ok: true; plan: Plan; remaining?: number } | { ok: false; error: string };

const UNAVAILABLE = 'The Copilot isn’t available right now. You can still write the plan yourself.';

/** Calls the `copilot` Edge Function. Never throws: every failure comes back as a plain sentence. */
export async function askCopilot(body: CopilotRequest): Promise<CopilotResult> {
  try {
    const { data, error } = await supabase.functions.invoke('copilot', { body });
    if (error) {
      const res = (error as { context?: Response }).context;
      let msg: string | undefined;
      try { msg = res && typeof res.json === 'function' ? ((await res.json()) as { error?: string })?.error : undefined; } catch { msg = undefined; }
      return { ok: false, error: msg && !/Something went wrong/i.test(msg) ? msg : res?.status === 404 ? UNAVAILABLE : msg ?? UNAVAILABLE };
    }
    const plan = (data as { plan?: Plan })?.plan;
    if (!plan || !Array.isArray(plan.milestones)) return { ok: false, error: UNAVAILABLE };
    return { ok: true, plan, remaining: (data as { remaining?: number }).remaining };
  } catch { return { ok: false, error: UNAVAILABLE }; }
}

/** What "Use this plan" puts into the Create form. Milestones keep their goal as the description; tasks keep their titles. */
export function planToForm(plan: Plan, keyPrefix = `cp-${Date.now()}`) {
  return {
    description: plan.problem_and_solution,
    mvpIn: bulletList(plan.in_v1),
    mvpOut: bulletList(plan.out_of_scope),
    roadmapWeeks: plan.roadmap_weeks,
    drafts: plan.milestones.map((m, i): MilestoneDraft => ({ key: `${keyPrefix}-${i}`, title: m.title, details: m.goal, startWeek: m.start_week, endWeek: m.end_week, tasks: m.tasks.map((t) => t.title) })),
    roles: plan.roles.map((r) => ({ title: r.title, hours: r.hours_per_week, description: r.why, skills: r.skills.join(', ') })),
  };
}
