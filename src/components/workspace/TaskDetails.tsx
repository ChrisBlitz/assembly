import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Text } from '@/components/ui/Text';
import { timeAgo } from '@/lib/format';
import { TASK_STATUS, useTaskEvents } from '@/lib/roadmapPlan';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Milestone, Task, User } from '@/types';

const day = (iso?: string) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 26 }}><Text variant="caption" className="w-[92px] text-[12.5px]">{label}</Text><View style={{ flex: 1 }}>{children}</View></View>
);
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <View style={{ gap: 4 }}><Text variant="label">{title}</Text>{children}</View>
);

/** The read view of one task, in clear sections: who and when, what it is, how it will be judged, the plan, the submission, and the founder's feedback. */
export function TaskDetails({ task: t, team, milestones, meId }: { task: Task; team: User[]; milestones: Milestone[]; meId: string }) {
  const events = useTaskEvents(t.id).data ?? [];
  const sub = [...events].reverse().find((e) => e.kind === 'submitted'); const fb = [...events].reverse().find((e) => e.kind === 'changes_requested' || (e.kind === 'approved' && e.body));
  const u = team.find((x) => x.id === t.assigneeId); const st = TASK_STATUS[t.status]; const ms = milestones.find((m) => m.id === t.milestoneId);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <Text variant="strong" className="text-[17px] leading-[23px]">{t.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <View style={{ borderColor: `${st.color}66`, backgroundColor: `${st.color}1A`, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 1 }}><Text variant="caption" className="text-[12px]" style={{ color: st.color }}>{st.label}</Text></View>
          {t.blocked && t.status !== 'done' ? <Text variant="caption" className="text-[12px]" style={{ color: colors.danger }}>Blocked: {t.blockedReason}</Text> : null}
        </View>
      </View>

      <View style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, gap: 2 }}>
        <Row label="Assigned to">{u ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Avatar user={u} size={20} /><Text variant="body" className="text-[13.5px]">{u.id === meId ? 'You' : u.name}</Text></View> : <Text variant="body" className="text-[13.5px]">Unassigned</Text>}</Row>
        <Row label="Priority"><Text variant="body" className="text-[13.5px]" style={t.priority === 'high' ? { color: colors.danger } : undefined}>{t.priority[0].toUpperCase() + t.priority.slice(1)}</Text></Row>
        <Row label="Due date"><Text variant="body" className="text-[13.5px]">{t.dueOn ? day(t.dueOn) : 'None'}</Text></Row>
        <Row label="Sprint"><Text variant="body" className="text-[13.5px]">{t.sprintNo ? `Phase ${t.sprintNo}` : 'Current phase'}</Text></Row>
        {ms ? <Row label="Milestone"><Text variant="body" className="text-[13.5px]" numberOfLines={1}>{ms.title}</Text></Row> : null}
      </View>

      {t.description ? <Section title="Description"><Text variant="body" className="text-[14px] leading-[20px]">{t.description}</Text></Section> : null}
      {t.acceptance ? <Section title="Acceptance criteria"><Text variant="body" className="text-[14px] leading-[20px]">{t.acceptance}</Text></Section> : null}
      {t.startNote ? <Section title={`Work plan${t.startedAt ? ` · ${timeAgo(t.startedAt)}` : ''}`}><Text variant="body" className="text-[14px] leading-[20px]">{t.startNote}</Text></Section> : null}
      {t.submittedSummary || sub ? (
        <Section title={`Submission${t.submittedAt ? ` · ${timeAgo(t.submittedAt)}` : ''}`}>
          <Text variant="body" className="text-[14px] leading-[20px]">{t.submittedSummary ?? sub?.body}</Text>
          {sub?.link ? <Text variant="caption" className="text-[13px]" style={{ textDecorationLine: 'underline' }}>{sub.link}</Text> : null}
          {sub?.screenshot ? <Text variant="caption" className="text-[13px]" style={{ textDecorationLine: 'underline' }}>Screenshot: {sub.screenshot}</Text> : null}
          {sub?.notes ? <Text variant="caption" className="text-[13px]">{sub.notes}</Text> : null}
        </Section>
      ) : null}
      {fb ? (
        <View style={{ borderLeftWidth: 3, borderLeftColor: fb.kind === 'approved' ? colors.live : colors.idea, paddingLeft: 10, gap: 2 }}>
          <Text variant="label">{fb.kind === 'approved' ? 'Approved' : 'Founder feedback'} · {timeAgo(fb.createdAt)}</Text>
          <Text variant="body" className="text-[14px] leading-[20px]">{fb.body}</Text>
        </View>
      ) : null}
    </View>
  );
}
