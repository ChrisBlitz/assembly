import { router, useLocalSearchParams } from 'expo-router';
import { Check, ChevronLeft, ChevronRight, GitBranch, Sparkles, Users, X } from 'lucide-react-native';
import { useMemo } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApplicantPipeline } from '@/components/ApplicantPipeline';
import { ContributionsList, VouchesList, useVouchCount } from '@/components/Contributions';
import { GithubWork } from '@/components/GithubWork';
import { PastProjectCard } from '@/components/PastProjectCard';
import { StatusBadge } from '@/components/StatusBadge';
import { TeamFit } from '@/components/TeamFit';
import { ToastHost } from '@/components/ToastHost';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { PressableScale } from '@/components/ui/PressableScale';
import { Section } from '@/components/ui/Section';
import { Text } from '@/components/ui/Text';
import { ProofOfWorkCard } from '@/components/ProofOfWorkCard';
import { acceptApplication, declineApplication } from '@/lib/decide';
import { answerLabel } from '@/lib/pipeline';
import { timeAgo } from '@/lib/format';
import { githubUsername } from '@/lib/github';
import { skillMatch } from '@/lib/match';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { hoursFit } from '@/lib/applyHelp';
import { openUrl } from '@/lib/links';
import { usePage, usePageTitle, useBarInset, useShell } from '@/lib/layout';
import { ApplicantWeb } from '@/components/ApplicantWeb';

export default function ApplicantDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { desktop } = useShell();
  return desktop ? <ApplicantWeb id={id} /> : <ApplicantMobile />;
}

function ApplicantMobile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('reading');
  const bar = useBarInset('reading');
  usePageTitle('Application');
  const me = useStore((s) => s.me);
  const apps = useStore((s) => s.applications);
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);

  const app = apps.find((a) => a.id === id);
  const applicant = users.find((u) => u.id === app?.applicantId);
  const project = projects.find((p) => p.id === app?.projectId);

  // Pending queue across all of my projects (oldest first) → fast "review next".
  const queue = useMemo(() => {
    const mine = new Set(projects.filter((p) => p.ownerId === me.id).map((p) => p.id));
    return apps.filter((a) => mine.has(a.projectId) && a.status === 'pending')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((a) => a.id);
  }, [apps, projects, me.id]);

  const applicantVouches = useVouchCount(app?.applicantId ?? '');
  if (!app || !applicant || !project) return null;
  const role = project.roles.find((r) => r.id === app.roleId);
  const hours = hoursFit(app.stakeAgreedHours, role?.hoursPerWeek ?? project.weeklyHours);
  const match = skillMatch(applicant, role, project);
  const idx = queue.indexOf(app.id);
  const isPending = app.status === 'pending';
  const ctx = { applicationId: app.id, applicantName: applicant.name, projectId: project.id, projectName: project.name, roleTitle: role?.title ?? 'the role' };
  const ghUser = githubUsername(applicant.github);
  const matchedSet = new Set((match?.matched ?? []).map((m) => m.toLowerCase()));

  const goTo = (target?: string) => (target ? router.replace(`/applicant/${target}`) : router.back());
  // After deciding: jump to the next pending one, else close.
  const advance = () => goTo(queue[idx + 1] ?? queue[idx - 1]);

  return (
    <View className="flex-1 bg-bg">
      <View className="mt-3 h-1 w-10 self-center rounded-full bg-line" />

      {isPending && queue.length > 1 && (
        <View className="flex-row items-center justify-between px-5 pt-3">
          <PressableScale onPress={() => goTo(queue[idx - 1])} disabled={idx <= 0} hitSlop={10} style={{ opacity: idx <= 0 ? 0.3 : 1 }}>
            <ChevronLeft size={22} color={colors.ink} />
          </PressableScale>
          <Text variant="meta">Reviewing {idx + 1} of {queue.length} pending</Text>
          <PressableScale onPress={() => goTo(queue[idx + 1])} disabled={idx >= queue.length - 1} hitSlop={10} style={{ opacity: idx >= queue.length - 1 ? 0.3 : 1 }}>
            <ChevronRight size={22} color={colors.ink} />
          </PressableScale>
        </View>
      )}

      <ScrollView contentContainerStyle={[{ padding: 20, paddingBottom: 150 }, head]} showsVerticalScrollIndicator={false}>
        <View className="items-center pt-2">
          <Avatar user={applicant} size={84} />
          <Text variant="title" className="mt-4">{applicant.name}</Text>
          <Text variant="body" className="mt-0.5">{applicant.headline || `@${applicant.handle}`}</Text>
          <View className="mt-3"><StatusBadge status={app.status} /></View>
          {answerLabel(app) ? <Text variant="caption" className="mt-2 text-[12.5px] font-semibold text-idea">{answerLabel(app)} · reply to keep it open</Text> : null}
        </View>

        {app.status === 'accepted' && (
          <PressableScale onPress={() => { router.back(); router.push(`/project/${project.id}`); }} to={0.985}>
            <View className="mt-5 flex-row items-center gap-3 rounded-2xl border border-live/30 bg-live/10 px-4 py-3.5">
              <Users size={18} color={colors.live} />
              <Text variant="strong" className="flex-1 text-live">On the {project.name} team as {role?.title}</Text>
              <Text variant="strong" className="font-semibold">View</Text>
            </View>
          </PressableScale>
        )}

        {isPending ? <ApplicantPipeline app={app} applicant={applicant} project={project} /> : null}

        <Section title="Proof of work">
          <ProofOfWorkCard user={applicant} />
        </Section>

        {app.week1Proposal ? (
          <Section title="Their first week">
            <View className="gap-3 rounded-[16px] border border-line bg-surface p-4">
              <Text variant="body" className="text-[16px] leading-[24px] text-[#2C2B28]">{app.week1Proposal}</Text>
              {hours ? <Text variant="strong" className={`text-[13.5px] ${hours.ok ? 'text-live' : 'text-idea'}`}>{hours.text}</Text> : null}
            </View>
          </Section>
        ) : null}

        <Section title="Applying for">
          <View className="rounded-[16px] border border-line bg-surface p-4">
            <Text variant="strong">{role?.title}</Text>
            <Text variant="caption" className="mt-0.5">{project.name} · {timeAgo(app.createdAt)}</Text>
            {match && (
              <View className="mt-3 border-t border-line pt-3">
                <Text variant="meta">Skill match · {match.label}</Text>
                <View className="mt-2 flex-row flex-wrap gap-1.5">
                  {(role?.skills.length ? role.skills : project.techStack).map((s) => (
                    <Chip key={s} label={s} size="sm" active={matchedSet.has(s.toLowerCase())} tone="accent" />
                  ))}
                </View>
              </View>
            )}
          </View>
        </Section>

        <Section title="Team fit">
          <TeamFit person={applicant} project={project} role={role} self={false} />
        </Section>

        {app.contribution?.trim() ? (
          <Section title="What they can contribute">
            <Text variant="body" className="text-[16px] leading-[24px] text-[#2C2B28]">{app.contribution}</Text>
          </Section>
        ) : null}

        {app.message.trim() ? (
          <Section title="Why they want to join">
            <Text variant="body" className="text-[16px] leading-[24px] text-[#2C2B28]">{app.message}</Text>
          </Section>
        ) : null}

        {(app.highlightedSkills.length > 0 || app.highlightedWork.length > 0) && (
          <Section title="Highlighted for this role">
            <View className="gap-3">
              {app.highlightedSkills.length > 0 && <View className="flex-row flex-wrap gap-2">{app.highlightedSkills.map((s) => <Chip key={s} label={s} size="sm" active tone="accent" icon={<Sparkles size={12} color={colors.accent} />} />)}</View>}
              {app.highlightedWork.map((w, i) => (
                <View key={i} className="rounded-[16px] border border-ink/20 bg-ink/5 p-4">
                  <Text variant="heading" className="text-[16px]">{w.name}</Text>
                  <Text variant="meta" className="mt-0.5 text-ink">{[w.role, w.year].filter(Boolean).join(' · ')}</Text>
                  {w.summary ? <Text variant="soft" className="mt-2 text-[14px] leading-[20px]">{w.summary}</Text> : null}
                </View>
              ))}
            </View>
          </Section>
        )}

        <Section title="Track record">
          <View className="gap-3">
            <ContributionsList userId={applicant.id} limit={3} />
            <View className="flex-row gap-5">
              <PressableScale onPress={() => router.push(`/u/${applicant.id}`)} hitSlop={8} haptic={false}><Text variant="strong" className="text-[13.5px] text-ink">View full portfolio</Text></PressableScale>
              <PressableScale onPress={() => { router.back(); router.push(`/chat/${applicant.id}`); }} hitSlop={8} haptic={false} accessibilityLabel={`Message ${applicant.name}`}><Text variant="strong" className="text-[13.5px] text-ink">Message</Text></PressableScale>
            </View>
          </View>
        </Section>

        {applicant.bio ? <Section title="About"><Text variant="body">{applicant.bio}</Text></Section> : null}

        <Section title="All skills">
          <View className="flex-row flex-wrap gap-2">{applicant.skills.map((s) => <Chip key={s} label={s} size="sm" />)}</View>
        </Section>

        {applicant.pastProjects?.length ? (
          <Section title={`Previous work · ${applicant.pastProjects.length}`}>
            <View className="gap-3">{applicant.pastProjects.map((pp) => <PastProjectCard key={pp.id} item={pp} />)}</View>
          </Section>
        ) : null}

        <Section title="Availability">
          <Text variant="strong">~{applicant.weeklyHours} hours / week · {applicant.experience}</Text>
        </Section>

        {ghUser ? (
          <Section title="GitHub">
            <GithubWork handle={applicant.github} featured={applicant.featuredRepos} />
          </Section>
        ) : null}

        {ghUser ? (
          <Section title="Links">
            <PressableScale onPress={() => openUrl(`https://github.com/${ghUser}`)} to={0.985}>
              <View className="flex-row items-center gap-3 rounded-2xl border border-line bg-surface p-4">
                <GitBranch size={18} color={colors.mute} />
                <Text variant="strong">github.com/{ghUser}</Text>
              </View>
            </PressableScale>
          </Section>
        ) : null}
      </ScrollView>

      <View style={[{ paddingBottom: Math.max(insets.bottom, 16) }, bar]} className="absolute bottom-0 left-0 right-0 border-t border-line bg-bg px-5 pt-3">
        {isPending ? (
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button label="Decline" variant="danger" icon={<X size={16} color={colors.danger} />}
                onPress={async () => { if (await declineApplication(ctx)) advance(); }} />
            </View>
            <View className="flex-1">
              <Button label="Accept" icon={<Check size={16} color={colors.onInk} />}
                onPress={async () => { if (await acceptApplication(ctx)) advance(); }} />
            </View>
          </View>
        ) : (
          <Button label="Close" variant="secondary" full onPress={() => router.back()} />
        )}
      </View>
      {Platform.OS !== 'web' && <ToastHost />}
    </View>
  );
}
