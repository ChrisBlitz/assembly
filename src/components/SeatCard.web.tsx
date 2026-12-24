import { router } from 'expo-router';
import { memo } from 'react';
import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { ExpandPress } from '@/components/ui/ExpandPress';
import { MatchRing } from '@/components/ui/MatchRing';
import { Tip } from '@/components/web/Tip';
import { Btn, Card, Chip, Dot, Sunk, Tx, Up } from '@/components/web/ui';
import { matchingRoles, seatHours, useExploreFilters } from '@/lib/exploreFilters';
import type { Surface } from '@/lib/discoveryLog';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Project, Role, User } from '@/types';

const low = (s: string) => s.trim().toLowerCase();

/**
 * Discover card, web design (Concept C): an open seat (the best-fitting role first), the match ring, the project and its
 * founder, why it fits (hours they need vs. the hours you offer, and which of your skills the seat uses), the team, and
 * Apply. All from the project's real roles and your real profile; the % is the same score the ranking uses.
 */
function SeatCardBase({ project, score, reasons, surface = 'other', rank, fill }: { project: Project; score?: number; reasons?: string[]; surface?: Surface; rank?: number; fill?: boolean }) {
  const filters = useExploreFilters();
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const applications = useStore((s) => s.applications);
  const dormant = project.lifecycle === 'dormant';
  const isMine = project.ownerId === me.id || project.team.some((t) => t.userId === me.id);
  const open: Role[] = project.recruiting && !dormant && !project.shippedAt ? project.roles.filter((r) => !r.filled) : [];
  const mine = new Set(me.skills.map(low));
  const hits = (r: Role) => r.skills.filter((s) => mine.has(low(s)));
  // The seat shown is one that passed the active filters (so a Design filter never shows a Frontend seat), preferring one I have
  // not applied to yet, then the one that uses most of my skills.
  const appOf = (r: Role) => applications.find((a) => a.roleId === r.id && a.applicantId === me.id && a.status !== 'expired');
  const fitting = open.length ? matchingRoles(project, filters, me.skills).filter((r) => open.some((o) => o.id === r.id)) : [];
  const pool0 = fitting.length ? fitting : open;
  const free = pool0.filter((r) => !appOf(r));
  const pool = free.length ? free : pool0;
  const role = pool.reduce<Role | undefined>((best, r) => (!best || hits(r).length > hits(best).length ? r : best), undefined);
  const app = role ? appOf(role) : undefined;
  const applied = !!app;
  const appliedLabel = app?.status === 'accepted' ? 'Accepted' : app?.status === 'pending' ? 'Pending' : 'Applied';
  const canApply = !!role && !isMine && !applied;
  const owner = users.find((u) => u.id === project.ownerId);
  const team = project.team.map((t) => users.find((u) => u.id === t.userId)).filter((u): u is User => !!u).slice(0, 3);
  const matched = role ? hits(role) : [];
  // Two different facts, kept apart: the stage chip (Idea / Building / Shipped) and whether the project is taking applications.
  const recruiting = project.shippedAt ? 'Shipped' : dormant ? 'Paused' : role ? 'Accepting applications' : 'Not recruiting';
  const dotTone = (role ? 'shp' : 'idea') as 'shp' | 'idea';
  const scoreTip = `Match score. How well your skills, interests, hours and experience fit this project${reasons?.length ? `: ${reasons.slice(0, 2).join('; ')}` : ''}.`;
  const stageTone = project.shippedAt ? 'shp' : dormant ? 'idea' : project.stage === 'idea' ? 'idea' : 'bld';
  const stageLabel = project.shippedAt ? 'Shipped' : dormant ? 'Paused' : project.stage === 'idea' ? 'Idea' : 'Building';
  const go = () => router.push(`/apply/${project.id}?role=${role!.id}`);

  return (
    <ExpandPress projectId={project.id} surface={surface} rank={rank} fill={fill} radius={12} hoverDim={false}>
      <Card hv pad={20} gap={12} style={fill ? { flex: 1 } : undefined}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Up>{role ? 'Open seat' : project.shippedAt ? 'Shipped' : 'Project'}</Up>
            <Tx s={20} w={600} lh={1.25} numberOfLines={2}>{role ? role.title : project.name}</Tx>
          </View>
          {score ? <Tip label={scoreTip} side="below-end" wrap><View accessibilityLabel={`${score}% match. ${scoreTip}`} style={{ alignItems: 'center', gap: 1 }}><MatchRing score={score} size={52} /><Tx mono s={10} tone="ink3" lh={1.2}>MATCH</Tx></View></Tip> : null}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Tx s={14} w={600} tone="white">{(project.name.trim()[0] ?? '?').toUpperCase()}</Tx></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Tx s={14} w={500} numberOfLines={1}>{project.name}</Tx>
            <Tx s={12} tone="ink3" numberOfLines={1}>{owner?.name ?? 'Founder'}</Tx>
          </View>
          <Chip tone={stageTone} dot>{stageLabel}</Chip>
        </View>

        <Tx s={13} tone="ink2" lh={1.5} numberOfLines={3}>{project.tagline}</Tx>

        {role ? (
          <Sunk style={{ padding: 12, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Tx s={13} tone="ink3">Time they need</Tx><Tx mono s={13} w={500}>{seatHours(role, project)} h/wk</Tx></View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Tx s={13} tone="ink3">You offer</Tx><Tx mono s={13} w={500}>{me.weeklyHours} h/wk</Tx></View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Tx s={13} tone="ink3">Your skills</Tx>
              {matched.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4, flex: 1 }}>{matched.slice(0, 3).map((s) => <Chip key={s} tone="or">{s}</Chip>)}</View>
                : <Tx s={13} tone="ink3">Partial</Tx>}
            </View>
          </Sunk>
        ) : (
          <Tx s={12.5} tone="ink3" numberOfLines={1}>{project.techStack.slice(0, 4).join(' · ') || project.category}</Tx>
        )}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: fill ? 'auto' : 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>{team.map((u) => <Avatar key={u.id} user={u} size={32} />)}</View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Dot tone={dotTone} /><Tx s={13} tone="ink2">{recruiting}</Tx></View>
          </View>
          {canApply ? <Btn kind="primary" size="sm" onPress={go}>Apply</Btn> : applied ? <Chip tone="bld">{appliedLabel}</Chip> : isMine ? <Chip>Your team</Chip> : null}
        </View>
      </Card>
    </ExpandPress>
  );
}

export const SeatCard = memo(SeatCardBase);
