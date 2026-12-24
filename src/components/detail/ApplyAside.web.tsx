import { View } from 'react-native';
import { MatchRing } from '@/components/ui/MatchRing';
import { Text } from '@/components/ui/Text';
import { SERIF } from '@/lib/layout';
import { scoreProject } from '@/lib/recommend';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, Role } from '@/types';

/** Apply page, right column: the seat as a ticket, the same design as the seats on Home. Hours on the stub, the project and role on the body. */
export function ApplyAside({ project, role }: { project: Project; role?: Role; draftAt?: number | null }) {
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const applications = useStore((s) => s.applications);
  const score = scoreProject(project, me, applications).score;
  const founder = users.find((u) => u.id === project.ownerId);
  const mine = new Set(me.skills.map((x) => x.toLowerCase()));
  const skills = role?.skills.length ? role.skills : project.techStack;
  const hours = role?.hoursPerWeek || project.weeklyHours;
  const notch = (top: boolean) => <View style={{ position: 'absolute', left: 105, [top ? 'top' : 'bottom']: -9, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line }} />;
  return (
    <View style={{ width: 380 }} accessibilityLabel="The seat you are applying for">
      <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: colors.line, borderRadius: 20, backgroundColor: colors.surface, overflow: 'hidden' }}>
        <View style={{ width: 114, padding: 16, justifyContent: 'space-between', backgroundColor: colors.bg, borderRightWidth: 2, borderRightColor: WEB_EXTRA.borderStrong, borderStyle: 'dashed' } as never}>
          <View><Text variant="label" style={{ fontSize: 10.5 }}>Hours</Text><Text variant="label" style={{ fontSize: 10.5 }}>per week</Text></View>
          <Text variant="strong" numberOfLines={1} style={[SERIF, { fontSize: String(hours).length > 1 ? 54 : 64, lineHeight: 60, whiteSpace: 'nowrap' } as never]}>{hours}</Text>
        </View>
        {notch(true)}{notch(false)}
        <View style={{ flex: 1, minWidth: 0, padding: 20, gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text variant="label">Applying to</Text>
              <Text variant="strong" style={[SERIF, { fontSize: 28, lineHeight: 32 }]} numberOfLines={2}>{project.name}</Text>
            </View>
            {score > 0 ? <MatchRing score={score} size={48} /> : null}
          </View>
          <View style={{ gap: 2 }}>
            {role ? <Text variant="strong" style={{ fontSize: 16 }}>{role.title}</Text> : null}
            {founder ? <Text variant="caption" style={{ fontSize: 13.5 }}>Founder {founder.name}</Text> : null}
          </View>
          {skills.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
              {skills.map((k) => { const have = mine.has(k.toLowerCase()); return (
                <View key={k} accessibilityLabel={`${k}${have ? ', on your profile' : ''}`} style={{ borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: have ? colors.accentSoft : 'transparent', borderWidth: 1, borderColor: have ? colors.accentSoft : colors.line }}>
                  <Text variant="strong" style={{ fontSize: 13, color: have ? colors.accentInk : colors.mute }}>{have ? '✓ ' : ''}{k}</Text>
                </View>
              ); })}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}
