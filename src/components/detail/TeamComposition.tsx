import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { flag } from '@/lib/geo';
import { recommendBuilders, teamCoverage } from '@/lib/teamCompat';
import { useTeammateAffinity } from '@/lib/recSignals';
import { useBlocks } from '@/lib/safety';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Project } from '@/types';

/**
 * For the founder: what the team covers, what it still needs, and the builders who would complement it best, each with a
 * score and the reasons behind it. Computed from real profiles and roles (lib/teamCompat.ts); suggestions only: nobody is
 * assigned or contacted for you.
 */
export function TeamComposition({ project, meId }: { project: Project; meId: string }) {
  const users = useStore((s) => s.users);
  const applications = useStore((s) => s.applications);
  const { blocked } = useBlocks();
  const affinity = useTeammateAffinity(project.id, project.recruiting);
  const members = useMemo(() => project.team.map((t) => users.find((u) => u.id === t.userId)).filter((u): u is NonNullable<typeof u> => !!u), [project.team, users]);
  const cov = useMemo(() => teamCoverage(project, members), [project, members]);
  const applied = useMemo(() => new Set(applications.filter((a) => a.projectId === project.id).map((a) => a.applicantId)), [applications, project.id]);
  const picks = useMemo(() => (project.recruiting ? recommendBuilders(project, users.filter((u) => !blocked.has(u.id) && u.id !== meId), members, applied, 4, affinity) : []), [project, users, blocked, members, applied, affinity, meId]);
  if (cov.needed.length === 0 && picks.length === 0) return null;

  return (
    <View className="gap-3">
      <Text variant="section" className="text-[17px]">Team composition</Text>
      <View className="gap-3 rounded-[16px] border border-line bg-surface p-4">
        <View className="gap-1.5">
          <Text variant="label">Skills the team has</Text>
          <View className="flex-row flex-wrap gap-1.5">{cov.covered.length ? cov.covered.map((s) => <View key={s} style={{ backgroundColor: colors.liveSoft }} className="rounded-md px-2 py-0.5"><Text variant="strong" style={{ color: colors.liveInk }} className="text-[12px]">{s}</Text></View>) : <Text variant="caption">None of the needed skills yet.</Text>}</View>
        </View>
        <View className="gap-1.5">
          <Text variant="label">Still missing</Text>
          <View className="flex-row flex-wrap gap-1.5">{cov.missing.length ? cov.missing.map((s) => <View key={s} style={{ backgroundColor: colors.warnSoft }} className="rounded-md px-2 py-0.5"><Text variant="strong" style={{ color: colors.warnInk }} className="text-[12px]">{s}</Text></View>) : <Text variant="caption">The team covers everything the open roles ask for.</Text>}</View>
        </View>
        {cov.gaps.length ? <Text variant="caption" className="text-[13px]">No {cov.gaps.map((g) => g.toLowerCase()).join(' or ')} person on the team yet.</Text> : null}
      </View>
      {picks.length > 0 ? (
        <View className="rounded-[16px] border border-line bg-surface">
          {picks.map((c, i) => (
            <View key={c.user.id} className={`gap-2 p-3.5 ${i ? 'border-t border-line' : ''}`}>
              <View className="flex-row items-center gap-3">
                <Avatar user={c.user} size={40} />
                <View className="flex-1">
                  <Text variant="strong" className="text-[15px]" numberOfLines={1}>{c.user.name}{c.user.country ? `  ${flag(c.user.country)}` : ''}</Text>
                  <Text variant="caption" className="text-[12.5px]" numberOfLines={1}>{c.user.headline || c.user.skills.slice(0, 3).join(' · ')}{c.role ? ` · fits ${c.role.title}` : ''}</Text>
                </View>
                <View accessibilityLabel={`${c.score}% team fit`} style={{ backgroundColor: colors.accentSoft }} className="rounded-lg px-2.5 py-1"><Text variant="strong" style={{ color: colors.accentInk }} className="text-[14px] font-bold">{c.score}%</Text></View>
              </View>
              <View className="gap-0.5 pl-[52px]">
                <Text variant="caption" className="text-[12px]">Why this match?</Text>
                {c.reasons.slice(0, 4).map((r) => <Text key={r} variant="body" className="text-[13px] leading-[18px]">· {r}</Text>)}
                {c.caution ? <Text variant="caption" style={{ color: colors.warnInk }} className="text-[12.5px]">{c.caution}</Text> : null}
              </View>
              <View className="items-start pl-[52px]"><PressableScale onPress={() => router.push(`/u/${c.user.id}`)} hitSlop={8} to={0.94} accessibilityLabel={`View ${c.user.name}’s profile`}><View className="rounded-lg border border-line px-3.5 py-1.5"><Text variant="strong" className="text-[13px]">View profile</Text></View></PressableScale></View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
