import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { lastProgress } from '@/lib/momentum';
import { useProjectPulse } from '@/lib/pulse';
import { colors } from '@/theme';
import type { Project } from '@/types';

const AMBER = colors.idea;
const DAY = 86_400_000;
const ago = (iso: string) => { const d = Math.floor((Date.now() - new Date(iso).getTime()) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? `${d} days ago` : d < 60 ? `${Math.floor(d / 7)} weeks ago` : `${Math.floor(d / 30)} months ago`; };

/**
 * "Is anyone actually building this?" — for people deciding whether to join.
 * Everything is project-level, and the headline rests on real progress (updates, finished tasks, milestones),
 * so edits or application replies can't make a stalled project look alive.
 */
export function ProjectPulse({ project }: { project: Project }) {
  const q = useProjectPulse(project.id);
  const p = q.data;
  const at = lastProgress(project);
  const days = at ? (Date.now() - new Date(at).getTime()) / DAY : null;
  const fresh = days === null && (Date.now() - new Date(project.createdAt).getTime()) / DAY <= 14;
  const dormant = project.lifecycle === 'dormant';

  const [headline, color] =
    dormant ? ['Dormant — paused by inactivity', colors.faint] as const
    : days !== null && days <= 14 ? ['Actively being built', colors.live] as const
    : days !== null && days <= 30 ? ['Slowing down', AMBER] as const
    : fresh ? ['Just started', colors.ink] as const
    : ['Quiet — no recent progress', colors.faint] as const;

  const open = project.roles.filter((r) => !r.filled).length;
  const shipped = project.milestones.filter((m) => m.done).length;
  const rows: { text: string; tone?: 'warn' }[] = [
    { text: at ? `Last progress ${ago(at)}` : 'No progress posted yet' },
    ...(p && (p.tasksDone30 > 0 || p.tasksOpen > 0) ? [{ text: `${p.tasksDone30} task${p.tasksDone30 === 1 ? '' : 's'} finished in the last 30 days · ${p.tasksOpen} open` }] : []),
    ...(project.milestones.length ? [{ text: `${shipped} of ${project.milestones.length} milestones reached` }] : []),
    ...(p && p.members > 1 ? [{ text: `${p.activeMembers} of ${p.members} people active in the last 2 weeks` }] : []),
    ...(p && (p.blocked > 0 || p.overdue > 0) ? [{ text: [p.blocked ? `${p.blocked} blocked` : '', p.overdue ? `${p.overdue} overdue` : ''].filter(Boolean).join(' · ') + ' task' + (p.blocked + p.overdue === 1 ? '' : 's'), tone: 'warn' as const }] : []),
    { text: dormant ? 'Not recruiting while dormant' : project.recruiting ? `Recruiting${open ? ` · ${open} open role${open === 1 ? '' : 's'}` : ''}` : 'Not recruiting right now' },
  ];

  return (
    <View className="rounded-[16px] border border-line bg-surface p-4">
      <View className="flex-row items-center gap-2.5">
        <View style={{ backgroundColor: color }} className="h-2.5 w-2.5 rounded-full" />
        <Text variant="strong" className="text-[15px]">{headline}</Text>
      </View>
      <View className="mt-3 gap-1.5">
        {rows.map((r) => <Text key={r.text} variant="soft" style={r.tone === 'warn' ? { color: AMBER } : undefined} className="text-[13.5px] leading-[19px]">{r.text}</Text>)}
      </View>
      <Text variant="caption" className="mt-3 text-[12px] leading-[16px]">About the project as a whole. Nothing here describes any one person.</Text>
    </View>
  );
}
