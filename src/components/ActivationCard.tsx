import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { pickStarters } from '@/lib/starterPicks';
import { useStore } from '@/lib/store';
import { useTrust } from '@/lib/trust';

const key = (uid: string) => `engineered.activation.hidden.${uid}`;

/**
 * The first-session guide: the three steps between "signed up" and "actually building" —
 * apply, get on a team, finish a task. Derived from real data, so it can't drift out of date,
 * and it disappears when complete or dismissed.
 */
export function ActivationCard() {
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const applications = useStore((s) => s.applications);
  const { contributions } = useTrust();
  const [hidden, setHidden] = useState(true); // assume hidden until storage answers (no flash)

  useEffect(() => {
    AsyncStorage.getItem(key(me.id)).then((v) => setHidden(v === '1')).catch(() => setHidden(false));
  }, [me.id]);

  const mine = projects.filter((p) => p.ownerId === me.id || p.team.some((t) => t.userId === me.id));
  const myApps = applications.filter((a) => a.applicantId === me.id);
  const pick = useMemo(() => pickStarters(projects, me, applications, 1)[0], [projects, me, applications]);
  const steps = [
    { key: 'apply', label: 'Apply', done: myApps.length > 0 || projects.some((p) => p.ownerId === me.id) },
    { key: 'join', label: 'Join a team', done: mine.length > 0 },
    { key: 'task', label: 'Check in', done: contributions.some((c) => c.userId === me.id && (c.checkinsCount > 0 || c.tasksDone > 0)) },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);

  const othersExist = projects.some((p) => p.ownerId !== me.id);
  if (hidden || !next || !othersExist) return null; // nothing to apply to yet → the empty state below already offers the one next step

  const hide = () => { setHidden(true); AsyncStorage.setItem(key(me.id), '1').catch(() => {}); };

  const content =
    next.key === 'apply'
      ? pick
        ? {
            title: `Apply to ${pick.project.name}`,
            body: `${pick.why[0]}. Applying takes about a minute, and we’ll draft your note for you.`,
            primary: { label: `Apply as ${pick.role.title}`, onPress: () => router.push(`/apply/${pick.project.id}?role=${pick.role.id}`) },
            secondary: { label: 'See project', onPress: () => router.push(`/project/${pick.project.id}`) },
          }
        : {
            title: 'Take your first step',
            body: 'Nothing is open that fits right now. Start your own project and let teammates find you.',
            primary: { label: 'Create a project', onPress: () => router.navigate('/create') },
          }
      : next.key === 'join'
      ? {
          title: 'Waiting to hear back',
          body: 'Owners usually reply within a few days. Applying to a second project is the best way to speed things up.',
          primary: { label: 'See my applications', onPress: () => router.navigate('/applications') },
        }
      : {
          title: 'Make your first check-in',
          body: `Open ${mine[0]?.name ?? 'your team'}’s workspace and check in with a link to what you did. That’s your first contribution on record.`,
          primary: { label: 'Open workspace', onPress: () => router.push(`/workspace/${mine[0].id}`) },
        };

  return (
    <Animated.View entering={FadeInDown.duration(350)}>
      <View className="overflow-hidden rounded-[18px] border border-ink/20 bg-surface p-5">
        <LinearGradient colors={['rgba(23,23,26,0.08)', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        <View className="flex-row items-center justify-between">
          <Text variant="label" className="text-ink">Get started · {doneCount} of {steps.length}</Text>
          <PressableScale onPress={hide} hitSlop={10}><Text variant="meta" className="text-[13px]">Hide</Text></PressableScale>
        </View>

        <Text variant="title" className="mt-3 text-[22px]">{content.title}</Text>
        <Text variant="soft" className="mt-1.5 text-[15px] leading-[22px]">{content.body}</Text>

        <View className="mt-4 flex-row gap-3">
          <View className="flex-1"><Button label={content.primary.label} full onPress={content.primary.onPress} /></View>
          {'secondary' in content && content.secondary ? (
            <View className="flex-1"><Button label={content.secondary.label} variant="secondary" full onPress={content.secondary.onPress} /></View>
          ) : null}
        </View>

        <View className="mt-5 flex-row gap-2">
          {steps.map((s, i) => {
            const current = s.key === next.key;
            return (
              <View key={s.key} className="flex-1 gap-1.5">
                <View className={`h-[5px] rounded-full ${s.done ? 'bg-live' : current ? 'bg-ink' : 'bg-line'}`} />
                <View className="flex-row items-center gap-1">
                  {s.done ? <Check size={12} color="#2E7D4F" strokeWidth={3} /> : null}
                  <Text variant="caption" className={`text-[12px] ${current ? 'font-semibold text-ink' : s.done ? 'text-mute' : 'text-faint'}`}>{i + 1}. {s.label}</Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </Animated.View>
  );
}
