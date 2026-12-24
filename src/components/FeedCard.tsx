import { ExpandPress } from '@/components/ui/ExpandPress';
import { Sparkles } from 'lucide-react-native';
import { View } from 'react-native';
import { AvatarStack } from '@/components/ui/Avatar';
import { CoverArt } from '@/components/ui/CoverArt';
import { StageBadge } from '@/components/ui/StageBadge';
import { Tag } from '@/components/ui/Tag';
import { Text } from '@/components/ui/Text';
import { activityLabel, momentum } from '@/lib/momentum';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Project } from '@/types';

/**
 * Discovery card: a big cover, who's building it, the roles it needs and a clear way in.
 * Built to answer "is this worth my time?" at a glance.
 */
export function FeedCard({ project, match, featured }: { project: Project; match?: { label: string; reason?: string }; featured?: boolean }) {
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.me);
  const owner = users.find((u) => u.id === project.ownerId);
  const team = project.team.map((t) => users.find((u) => u.id === t.userId)).filter(Boolean) as typeof users;
  const openRoles = project.roles.filter((r) => !r.filled);
  const act = activityLabel(project);
  const m = momentum(project);
  const joinable = openRoles.length > 0 && project.lifecycle === 'active' && project.ownerId !== me.id && !project.team.some((t) => t.userId === me.id);
  const pct = m.totalMilestones ? m.shipped / m.totalMilestones : 0;
  const extra = Math.max(0, team.length - 3);

  return (
    <ExpandPress projectId={project.id} to={0.985} style={{ opacity: act.level === 'quiet' ? 0.88 : 1 }}>
      <View
        style={featured ? { borderColor: 'rgba(194,65,12,0.55)', shadowColor: colors.accent, shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 0 }, elevation: 8 } : undefined}
        className={`rounded-[16px] border bg-surface p-3 ${featured ? '' : 'border-line'}`}>
        <View>
          <CoverArt category={project.category} name={project.name} height={158} radius={16} />
          <View className="absolute left-2.5 top-2.5"><StageBadge stage={project.stage} compact /></View>
          <View className="absolute right-2.5 top-2.5 flex-row items-center gap-1.5 rounded-full px-2.5 py-1" style={{ backgroundColor: 'rgba(6,9,16,0.72)' }}>
            <View style={{ backgroundColor: act.color }} className="h-1.5 w-1.5 rounded-full" />
            <Text variant="caption" className="text-[12px] font-semibold" style={{ color: act.color }}>{act.text}</Text>
          </View>
          <View className="absolute bottom-2.5 right-2.5 flex-row items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5" style={{ backgroundColor: 'rgba(6,9,16,0.6)' }}>
            <AvatarStack users={team} size={24} max={3} />
            {extra > 0 ? <Text variant="caption" className="text-[12px] font-semibold text-ink">+{extra}</Text> : null}
          </View>
        </View>

        <View className="px-1 pt-3">
          <Text variant="heading" className="text-[18px] leading-[23px]" numberOfLines={2}>{project.name}</Text>
          <Text variant="meta" className="mt-0.5 text-[13px]" numberOfLines={1}>{owner ? `${owner.name} · ` : ''}{project.category}</Text>
          <Text variant="soft" className="mt-2 text-[14px] leading-[20px]" numberOfLines={2}>{project.tagline}</Text>

          {match ? (
            <View className="mt-3 flex-row items-center gap-2 self-start rounded-xl bg-ink/5 px-3 py-2">
              <Sparkles size={14} color={colors.accent} />
              <Text variant="meta" className="shrink text-[12.5px]" numberOfLines={1}>
                <Text variant="meta" className="text-[12.5px] font-semibold text-accent">{match.label}</Text>{match.reason ? ` · ${match.reason}` : ''}
              </Text>
            </View>
          ) : null}

          {/* Roles needed — the opportunity, spelled out */}
          {openRoles.length > 0 ? (
            <View className="mt-3 flex-row flex-wrap gap-1.5">
              {openRoles.slice(0, 2).map((r) => <Tag key={r.id} tone="accent" label={`${r.title} · ${r.hoursPerWeek}h`} />)}
              {openRoles.length > 2 ? <Tag label={`+${openRoles.length - 2} more`} /> : null}
            </View>
          ) : null}

          {m.totalMilestones > 0 ? (
            <View className="mt-3">
              <View className="h-1.5 overflow-hidden rounded-full bg-line"><View style={{ width: `${Math.max(pct * 100, 6)}%` }} className="h-1.5 rounded-full bg-ink" /></View>
              <Text variant="caption" className="mt-1.5 text-[12px]">{m.shipped}/{m.totalMilestones} milestones shipped{m.updates30 ? ` · ${m.updates30} update${m.updates30 === 1 ? '' : 's'} this month` : ''}</Text>
            </View>
          ) : null}

          <View className="mt-3 flex-row items-center justify-between border-t border-line pt-3">
            <Text variant="strong" className="text-[13.5px]">
              {openRoles.length > 0 ? `${openRoles.length} open ${openRoles.length === 1 ? 'role' : 'roles'}` : 'Team full'}
              <Text variant="meta" className="text-[13px]">{`  ·  ~${project.weeklyHours}h/wk`}</Text>
            </Text>
            {joinable ? (
              <View className="rounded-[10px] bg-ink px-3.5 py-2"><Text variant="strong" className="text-[13.5px] font-semibold text-white">Apply →</Text></View>
            ) : null}
          </View>
        </View>
      </View>
    </ExpandPress>
  );
}
