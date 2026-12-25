import { AlertTriangle, Clock, Eye } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Btn, Tx } from '@/components/web/ui';
import { sprintClock, startSprint } from '@/lib/sprint';
import type { SprintPlan } from '@/lib/roadmapPlan';
import { currentSprint, sprintProgress, sprintState } from '@/lib/sprintBoard';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, Task } from '@/types';

const short = (iso?: string) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const PILL = { Draft: { bg: WEB_EXTRA.sunken, fg: colors.mute }, Active: { bg: colors.liveSoft ?? '#DDEBE0', fg: colors.liveInk ?? colors.live }, Completed: { bg: WEB_EXTRA.sunken, fg: colors.ink } } as const;

/**
 * The top of the board: which sprint you are looking at, its status (distinct from the project's stage), its goal and dates, progress,
 * what needs attention, and (founder only) the sprint actions. `viewN` may be an earlier sprint (read-only history) or a draft.
 */
export function SprintHeader({ project, viewN, numbers, plan, tasks, isOwner, checkinDue, onSelect, onComplete, onRelease, onPlan, onStarted }: {
  project: Project; viewN: number; numbers: number[]; plan?: SprintPlan; tasks: Task[]; isOwner: boolean; checkinDue: boolean;
  onSelect: (n: number) => void; onComplete: () => void; onRelease: () => void; onPlan: () => void; onStarted: () => void;
}) {
  const cur = currentSprint(project); const state0 = sprintState(project);
  const released = state0 !== 'not_started';
  const status: 'Draft' | 'Active' | 'Completed' = !released || viewN > cur ? 'Draft' : viewN < cur ? 'Completed' : state0 === 'completed' ? 'Completed' : 'Active';
  const viewingCurrent = viewN === cur; const g = sprintProgress(tasks); const clock = released && viewingCurrent ? sprintClock(project) : null;
  const label = (k: number) => `Phase ${k}`;
  const dates = clock ? `${short(clock.startsOn)} – ${short(clock.endsOn)}` : plan?.startsOn ? `${short(plan.startsOn)}${plan.endsOn ? ` – ${short(plan.endsOn)}` : ''}` : '';
  const blocked = tasks.filter((t) => t.blocked && t.status !== 'done').length;
  const attention: { Icon: typeof Clock; text: string; red?: boolean }[] = [
    ...(g.review ? [{ Icon: Eye, text: `${g.review} awaiting review` }] : []),
    ...(blocked ? [{ Icon: AlertTriangle, text: `${blocked} blocked`, red: true }] : []),
    ...(checkinDue && status === 'Active' ? [{ Icon: Clock, text: 'Check-in due Sunday 12:00 UTC' }] : []),
  ];
  const pill = PILL[status];
  return (
    <View accessibilityLabel="Sprint" style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface, paddingVertical: 18, paddingHorizontal: 22, gap: 12, boxShadow: '0 1px 2px rgba(23,23,26,0.04), 0 12px 28px -18px rgba(23,23,26,0.18)' } as never}>
      {numbers.length > 1 ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        {numbers.length > 1 ? <View accessibilityRole={'tablist' as never} style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          <Tx s={12.5} tone="ink3">Phase</Tx>
          {numbers.map((k) => (
            <Pressable key={k} accessibilityRole="tab" aria-selected={k === viewN} accessibilityLabel={`${label(k)}${k === cur && released ? ', current' : ''}`} onPress={() => onSelect(k)}
              style={{ paddingHorizontal: 10, height: 28, borderRadius: 8, justifyContent: 'center', backgroundColor: k === viewN ? colors.ink : 'transparent' }}>
              <Tx s={12.5} w={500} tone={k === viewN ? 'white' : 'ink2'}>{k}</Tx>
            </Pressable>
          ))}
        </View> : <View />}
      </View> : null}

      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <View style={{ gap: 3, flexShrink: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Tx serif s={26} lh={1.1} style={{ letterSpacing: -0.4 }}>{label(viewN)}{plan?.name ? ` — ${plan.name}` : ''}</Tx>
          <View style={{ backgroundColor: pill.bg, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 3 }}><Tx s={12} w={500} style={{ color: pill.fg }}>{status}</Tx></View>
          {dates ? <Tx s={13} tone="ink3">{dates}</Tx> : status === 'Draft' ? <Tx s={13} tone="ink3">Not released: the team can’t see it yet</Tx> : null}
        </View>
        {plan?.objective ? <Tx s={13.5} tone="ink2">{plan.objective}</Tx> : isOwner && status !== 'Completed' ? <Tx s={13} tone="ink3">No objective yet. Add one in Plan.</Tx> : null}
      </View>
      {isOwner ? (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Btn size="sm" onPress={onPlan}>{viewN > cur || !released ? 'Edit phase' : 'Plan phases'}</Btn>
            {viewingCurrent && status === 'Active' ? <Btn size="sm" kind="primary" onPress={onComplete}>Complete phase</Btn> : null}
            {viewingCurrent && status === 'Completed' ? <Btn size="sm" kind="primary" onPress={onRelease}>{`Release Phase ${cur + 1}`}</Btn> : null}
            {!released && viewN === 1 ? <Btn size="sm" kind="primary" onPress={() => { void startSprint(project.id).then(onStarted).catch(() => onPlan()); }}>Release Phase 1</Btn> : null}
          </View>
        ) : null}
      </View>

      {g.total ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: g.pct }} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: WEB_EXTRA.sunken, overflow: 'hidden' }}><View style={{ width: `${g.pct}%`, height: 8, borderRadius: 4, backgroundColor: colors.live }} /></View>
          <Tx s={12.5} tone="ink2">{g.done} of {g.total} approved</Tx>
        </View>
      ) : null}

      {attention.length ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {attention.map(({ Icon, text, red }) => (
            <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: red ? WEB_EXTRA.chipBlocked : colors.line, backgroundColor: red ? WEB_EXTRA.dangerSoft : WEB_EXTRA.sunken, borderRadius: 999, paddingHorizontal: 10, height: 26 }}>
              <Icon size={13} color={red ? colors.danger : colors.mute} /><Tx s={12.5} tone={red ? 'red' : 'ink2'}>{text}</Tx>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
