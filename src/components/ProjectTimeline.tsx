import { View } from 'react-native';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { describeEvent, isMilestoneEvent, useTimeline } from '@/lib/timeline';
import { colors } from '@/theme';
import type { User } from '@/types';

import { pick } from '@/theme/scheme';
const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });

/** A project's history, newest first, as a vertical line of dots. Big moments (milestones, finished sprints, shipping) are filled. */
export function ProjectTimeline({ projectId, users }: { projectId: string; users: User[] }) {
  const q = useTimeline([projectId]);
  const events = q.data ?? [];
  return (
    <View className="gap-2.5">
      <Text variant="label" className="px-1">Timeline</Text>
      {q.isLoading ? <View className="gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} height={20} radius={6} />)}</View>
        : q.error || events.length === 0 ? <Text variant="caption" className="px-1 text-[13px]">{q.error ? 'The timeline isn’t available yet.' : 'Nothing has happened yet.'}</Text>
        : (
          <View className="rounded-[14px] border border-line bg-surface px-4 pt-4">
            {events.map((e, i) => {
              const big = isMilestoneEvent(e.kind); const last = i === events.length - 1;
              return (
                <View key={e.id} className="flex-row gap-3.5">
                  <View className="w-3.5 items-center">
                    <View style={{ backgroundColor: big ? colors.ink : colors.surface, borderColor: big ? colors.ink : e.kind === 'created' ? colors.ink : pick('#CFCBC2', '#4A4741') }} className="mt-1 h-3 w-3 rounded-full border-2" />
                    {!last ? <View className="w-0.5 flex-1 bg-line" style={{ minHeight: 18 }} /> : null}
                  </View>
                  <View className="flex-1 flex-row justify-between gap-3 pb-4">
                    <Text variant="body" className={`flex-1 text-[14px] leading-[19px] ${big ? 'font-semibold text-ink' : 'text-ink'}`} style={big ? { fontFamily: 'Geist_600SemiBold' } : undefined}>{describeEvent(e, users.find((u) => u.id === e.actorId)?.name.split(' ')[0])}</Text>
                    <Text variant="label" className="text-[12px] normal-case tracking-normal">{fmt(e.createdAt)}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
    </View>
  );
}
