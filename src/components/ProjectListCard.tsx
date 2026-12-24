import { Image } from 'expo-image';
import { memo } from 'react';
import { View } from 'react-native';
import { HealthBadge } from '@/components/HealthBadge';
import { ExpandPress } from '@/components/ui/ExpandPress';
import { MatchBadge, RoleChip } from '@/components/ui/MatchBadge';
import { SeatCard } from '@/components/SeatCard';
import { StageBadge } from '@/components/ui/StageBadge';
import { useShell } from '@/lib/layout';
import { StatusPill } from '@/components/ui/StatusPill';
import { Text } from '@/components/ui/Text';
import { useStore } from '@/lib/store';
import type { Project, Role, User } from '@/types';
import type { Surface } from '@/lib/discoveryLog';

import { pick } from '@/theme/scheme';
const low = (s: string) => s.trim().toLowerCase();
/** A role is "yours" when it asks for at least one skill you have. */
export const roleFitsMe = (r: Role, me: Pick<User, 'skills'>) => { const mine = new Set(me.skills.map(low)); return r.skills.some((s) => mine.has(low(s))); };

/**
 * The one short "why it fits" line under the pitch, from data the card already has: the skills of yours that the
 * best-fitting open role asks for ("Matches Python, React"). Nothing when no role fits.
 */
export function fitLine(open: Role[], me: Pick<User, 'skills'>, weeklyHours: number): string | null {
  const mine = new Set(me.skills.map(low));
  let best: { role: Role; skills: string[] } | null = null;
  for (const r of open) {
    const hit = r.skills.filter((s) => mine.has(low(s)));
    if (hit.length && (!best || hit.length > best.skills.length)) best = { role: r, skills: hit };
  }
  if (!best) return null;
  void weeklyHours; // hours already sit on the meta line below; this line is skills only
  return `Matches ${best.skills.slice(0, 3).join(', ')}`;
}

/** Up to three tags, then "+N" for the rest: never cut off with "…". */
export function stackLine(tags: string[], max = 3): { shown: string[]; more: number } {
  return { shown: tags.slice(0, max), more: Math.max(0, tags.length - max) };
}

/** The square initial (or the cover, when there is one) used on project rows and cards. */
export function ProjectTile({ project, size = 40, dark }: { project: Pick<Project, 'name' | 'coverUrl'>; size?: number; dark?: boolean }) {
  const radius = Math.round(size / 4);
  if (project.coverUrl) {
    return <Image source={{ uri: project.coverUrl }} style={{ width: size, height: size, borderRadius: radius, backgroundColor: pick('#ECEAE4', '#2A2926') }} contentFit="cover" accessibilityLabel={`${project.name} cover`} />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: radius }} className={`items-center justify-center ${dark ? 'bg-ink' : 'border border-line bg-bg'}`}>
      <Text variant="strong" style={{ fontSize: size * 0.38 }} className={`font-bold ${dark ? 'text-white' : 'text-ink'}`}>{(project.name.trim()[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

/**
 * The Discover card: initial, name, match % (top right), pitch, why it fits, stage and activity, the open roles (yours in
 * orange), then the stack and team/hours on their own lines.
 */
const DAY = 86_400_000;
const daysAgo = (iso: string) => { const d = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / DAY)); return d === 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago`; };

/**
 * The activity note on the meta line. Shipped projects say when they shipped (never "last activity"); only projects
 * still in Idea/Building get health or a staleness label (from lib/health, unchanged).
 */
function Activity({ project }: { project: Project }) {
  if (project.shippedAt) return <Text variant="caption" className="text-[12.5px] text-faint">· Shipped {daysAgo(project.shippedAt)}</Text>;
  if (project.stage === 'live') return null;
  return <><Text variant="caption" className="text-[12.5px] text-faint">·</Text><HealthBadge project={project} /></>;
}

function MobileProjectCard({ project, match, surface = 'other', rank, fill }: { project: Project; match?: { label?: string; reasons: string[]; score?: number }; surface?: Surface; rank?: number;
  /** Stretch to the row's height (desktop grid), so cards side by side line up. */
  fill?: boolean }) {
  const me = useStore((s) => s.me);
  const dormant = project.lifecycle === 'dormant';
  // Only advertise seats someone can actually apply for.
  const open = project.recruiting && !dormant ? project.roles.filter((r) => !r.filled) : [];
  const members = project.team.length;
  const why = match?.score ? fitLine(open, me, project.weeklyHours) : null;
  const stack = stackLine(project.techStack.length ? project.techStack : [project.category]);

  return (
    <ExpandPress projectId={project.id} surface={surface} rank={rank} fill={fill}>
      <View className={`assembly-card gap-3 rounded-2xl border border-line bg-surface p-4 ${fill ? 'flex-1' : ''}`}>
        <View className="flex-row items-start gap-3">
          <ProjectTile project={project} />
          <View className="flex-1 gap-1">
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <Text variant="strong" className="shrink text-[16.5px] font-semibold leading-[21px]" numberOfLines={2}>{project.name}</Text>
              {dormant ? <StatusPill label="Paused" tone="neutral" /> : <StageBadge stage={project.stage} />}
            </View>
            <Text variant="body" className="text-[14px] leading-[19px]" numberOfLines={2}>{project.tagline}</Text>
            {why ? <Text variant="caption" accessibilityLabel={`Why it fits: ${why}`} className="text-[12px] leading-[16px] text-faint">{why}</Text> : null}
          </View>
          {match?.score ? <MatchBadge score={match.score} /> : null}
        </View>

        {open.length > 0 ? (
          <View className="flex-row flex-wrap gap-1.5">
            {open.slice(0, 4).map((r) => <RoleChip key={r.id} title={r.title} fits={roleFitsMe(r, me)} />)}
          </View>
        ) : null}

        <View className={`gap-1 ${fill ? 'mt-auto' : ''}`}>
          <Text variant="caption" className="text-[12.5px] text-faint">{stack.shown.join(' · ')}{stack.more ? ` · +${stack.more}` : ''}</Text>
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text variant="caption" className="text-[12.5px] text-faint">{members} {members === 1 ? 'member' : 'members'} · {project.weeklyHours} h/wk</Text>
            <Activity project={project} />
          </View>
        </View>
      </View>
    </ExpandPress>
  );
}

/** Memoised: the feed re-renders on every keystroke and focus change, but a card only needs to when its own project or explanation changes. */
function ProjectListCardBase(props: { project: Project; match?: { label?: string; reasons: string[]; score?: number }; surface?: Surface; rank?: number; fill?: boolean }) {
  const { wide } = useShell(); // browsers ≥768px get the web design's seat card; phones (always false) keep this one
  return wide ? <SeatCard project={props.project} score={props.match?.score} reasons={props.match?.reasons} surface={props.surface} rank={props.rank} fill={props.fill} /> : <MobileProjectCard {...props} />;
}

export const ProjectListCard = memo(ProjectListCardBase);
