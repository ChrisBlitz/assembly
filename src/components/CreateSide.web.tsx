import { Check } from 'lucide-react-native';
import { View } from 'react-native';
import { ProjectTile } from '@/components/ProjectListCard';
import { StageBadge } from '@/components/ui/StageBadge';
import { Text } from '@/components/ui/Text';
import { SERIF } from '@/lib/layout';
import { useGithubCapability } from '@/lib/authProviders';
import { useGithubAccount } from '@/lib/githubAuth';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Stage } from '@/types';

/** Left: where you are in the four steps. */
export function CreateStepper({ steps, step, title = 'Create project', width = 200 }: { steps: string[]; step: number; title?: string; width?: number }) {
  return (
    <View style={{ width, paddingTop: 8, gap: 4 }} accessibilityLabel="Steps">
      <Text variant="label" className="pb-3">{title}</Text>
      {steps.map((label, i) => (
        <View key={label} className="flex-row items-center gap-3 py-2">
          <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: i < step ? colors.ink : 'transparent', borderWidth: i < step ? 0 : 1, borderColor: i === step ? colors.ink : WEB_EXTRA.borderStrong }}>
            {i < step ? <Check size={13} color={colors.onInk} strokeWidth={3} /> : <Text variant="strong" style={{ color: i === step ? colors.ink : colors.faint }} className="text-[12px] font-semibold">{i + 1}</Text>}
          </View>
          <Text variant="strong" className={`text-[14px] ${i === step ? 'font-semibold text-ink' : 'font-normal text-faint'}`}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Right: how the project will look in Discover, built live from what you've typed, and what's still missing. */
export function CreateAside({ title, pitch, stage, roles, tech, width = 380 }: { title: string; pitch: string; stage: string; roles: string[]; tech: string[]; width?: number }) {
  const me = useStore((s) => s.me);
  return (
    <View style={{ width, gap: 16, paddingTop: 8 }}>
      <Text variant="label">How it will look in Discover</Text>
      <View className="gap-3 rounded-xl border border-line bg-surface p-5">
        <View className="flex-row items-center gap-3">
          <ProjectTile project={{ name: title.trim() || 'Your project' }} size={40} />
          <View className="flex-1">
            <View className="flex-row flex-wrap items-center gap-2"><Text variant="strong" style={[SERIF, { fontSize: 19 }]} numberOfLines={1}>{title.trim() || 'Your project'}</Text><StageBadge stage={stage as Stage} /></View>
            <Text variant="caption" className="text-[12.5px]">Founder {me.name}</Text>
          </View>
        </View>
        <Text variant="body" className="text-[14px] leading-[20px]">{pitch.trim() || 'Your one-line pitch will show here.'}</Text>
        {roles.length ? <View className="flex-row flex-wrap gap-1.5">{roles.map((r) => <View key={r} className="rounded-md border border-line px-2 py-0.5"><Text variant="strong" className="text-[12px] font-medium">{r}</Text></View>)}</View> : null}
        {tech.length ? <Text variant="caption" className="font-mono text-[12px]">{tech.slice(0, 4).join(' · ')}</Text> : null}
      </View>
    </View>
  );
}

/** Onboarding, right: the profile you're building, live. GitHub shows its real state (connect it from Settings). */
export function ProfilePreview({ name, level, skills, hours, interests, width = 352, fill = false, headline, bio, place, languages }: { name: string; level: string; skills: string[]; hours: number; interests: string[]; width?: number; fill?: boolean; headline?: string; bio?: string; place?: string; languages?: string[] }) {
  const { data: gh } = useGithubAccount(useStore((s) => s.me.id));
  const githubConnect = useGithubCapability('connect');
  return (
    <View style={{ width, gap: 16, paddingTop: 8, ...(fill ? { flex: 1 } : null) }}>
      <Text variant="label">Your builder profile</Text>
      <View className="gap-4 rounded-xl border border-line bg-surface p-5" style={fill ? { flex: 1, justifyContent: 'space-between' } : undefined}>
        <View className="flex-row items-center gap-3">
          <View style={{ backgroundColor: WEB_EXTRA.borderStrong }} className="h-11 w-11 items-center justify-center rounded-full"><Text variant="strong" style={[SERIF, { fontSize: 16 }]}>{name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?'}</Text></View>
          <View className="flex-1"><Text variant="strong" style={[SERIF, { fontSize: 19 }]} numberOfLines={1}>{name}</Text><Text variant="caption" className="text-[12.5px]" numberOfLines={2}>{headline || `${level} builder`}</Text></View>
        </View>
        <View className="gap-2 border-t border-hairline pt-3.5"><Text variant="label">Skills</Text>
          {skills.length ? <View className="flex-row flex-wrap gap-1.5">{skills.map((x) => <View key={x} className="rounded-md border border-line px-2 py-0.5"><Text variant="strong" className="text-[12px] font-medium">{x}</Text></View>)}</View> : <Text variant="caption" className="text-[12.5px]">None picked yet.</Text>}</View>
        {interests.length ? <View className="gap-2"><Text variant="label">Interests</Text><View className="flex-row flex-wrap gap-1.5">{interests.map((x) => <View key={x} style={{ backgroundColor: WEB_EXTRA.sunken }} className="rounded-md px-2 py-0.5"><Text variant="strong" className="text-[12px] font-medium">{x}</Text></View>)}</View></View> : null}
        {bio ? <View className="gap-1"><Text variant="label">About</Text><Text variant="caption" className="text-[12.5px] leading-[18px]" numberOfLines={4}>{bio}</Text></View> : null}
        {place || languages?.length ? <View className="gap-1"><Text variant="label">Based in</Text><Text variant="caption" className="text-[12.5px]" numberOfLines={2}>{[place, languages?.length ? languages.join(', ') : ''].filter(Boolean).join(' · ')}</Text></View> : null}
        <View className="gap-1"><Text variant="label">Availability</Text><Text variant="strong" style={[SERIF, { fontSize: 16 }]}>{hours} hours a week</Text></View>
        {gh || githubConnect ? <View className="gap-1"><Text variant="label">GitHub</Text><Text variant="caption" className="text-[12.5px]">{gh ? `Connected as @${gh.login}` : 'Not verified yet'}</Text></View> : null}
      </View>
    </View>
  );
}
