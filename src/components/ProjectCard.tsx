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
 * Feed card: cover on the left; name, tags, pitch and people on the right. Trust signals
 * (activity, updates) sit on one quiet line. `featured` gives the glowing blue edge.
 */
export function ProjectCard({ project, match, featured }: { project: Project; match?: { label: string; reason?: string }; featured?: boolean }) {
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.me);
  const open = project.roles.filter((r) => !r.filled).length;
  const team = project.team.map((m) => users.find((u) => u.id === m.userId)).filter(Boolean) as typeof users;
  const act = activityLabel(project);
  const m = momentum(project);
  const quiet = act.level === 'quiet';
  const joinable = open > 0 && project.lifecycle === 'active' && project.ownerId !== me.id && !project.team.some((t) => t.userId === me.id);

  return (
    <ExpandPress projectId={project.id} to={0.985} style={{ opacity: quiet ? 0.85 : 1 }}>
      <View
        style={featured ? { borderColor: 'rgba(194,65,12,0.55)', shadowColor: colors.accent, shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 0 }, elevation: 8 } : undefined}
        className={`rounded-[16px] border bg-surface p-3.5 ${featured ? '' : 'border-line'}`}>
        <View className="flex-row gap-3.5">
          <View>
            <CoverArt category={project.category} name={project.name} size={104} radius={14} />
            <View className="absolute left-1.5 top-1.5"><StageBadge stage={project.stage} compact /></View>
          </View>

          <View className="flex-1">
            <Text variant="heading" className="text-[17px] leading-[22px]" numberOfLines={2}>{project.name}</Text>
            <View className="mt-1.5 flex-row flex-wrap gap-1.5">
              <Tag label={project.category} />
              {project.techStack[0] ? <Tag label={project.techStack[0]} /> : null}
            </View>
            <Text variant="soft" className="mt-2 text-[13.5px] leading-[19px]" numberOfLines={3}>{project.tagline}</Text>
          </View>
        </View>

        {match ? (
          <View className="mt-3 flex-row items-center gap-2 self-start rounded-xl bg-ink/5 px-3 py-2">
            <Sparkles size={14} color={colors.accent} />
            <Text variant="meta" className="shrink text-[12.5px]" numberOfLines={1}>
              <Text variant="meta" className="text-[12.5px] font-semibold text-accent">{match.label}</Text>{match.reason ? ` · ${match.reason}` : ''}
            </Text>
          </View>
        ) : null}

        <View className="mt-3 flex-row items-center justify-between">
          <View className="flex-1 flex-row items-center gap-2.5">
            <AvatarStack users={team} size={26} max={3} />
            <Text variant="meta" className="text-[13px]" numberOfLines={1}>
              {project.team.length} {project.team.length === 1 ? 'member' : 'members'}{open > 0 ? ` · ${open} open` : ''}
            </Text>
          </View>
          {joinable ? (
            <View className="rounded-[10px] bg-ink px-3.5 py-1.5"><Text variant="strong" className="text-[13px] font-semibold text-white">Apply →</Text></View>
          ) : open === 0 ? <Text variant="meta" className="text-[12.5px]">Team full</Text> : null}
        </View>

        <View className="mt-2.5 flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <View className="flex-row items-center gap-1.5">
            <View style={{ backgroundColor: act.color }} className="h-1.5 w-1.5 rounded-full" />
            <Text variant="caption" className="text-[12px] font-semibold" style={{ color: act.color }}>{act.text}</Text>
          </View>
          {m.updates30 > 0 ? <Text variant="caption" className="text-[12px]">{m.updates30} update{m.updates30 === 1 ? '' : 's'} · 30d</Text> : null}
          {m.totalMilestones > 0 ? <Text variant="caption" className="text-[12px]">{m.shipped}/{m.totalMilestones} shipped</Text> : null}
          <Text variant="caption" className="text-[12px]">~{project.weeklyHours}h/wk</Text>
        </View>
      </View>
    </ExpandPress>
  );
}
