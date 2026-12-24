import { Check, Circle } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { plannedDays, startChecks, startSprint } from '@/lib/sprint';
import { actions } from '@/lib/store';
import { colors } from '@/theme';
import type { Project } from '@/types';

/** Before the sprint starts: what is still missing, and (for the founder) the button that starts it. */
export function StartSprintCard({ project, isOwner, ownerName }: { project: Project; isOwner: boolean; ownerName: string }) {
  const [busy, setBusy] = useState(false);
  const checks = startChecks(project);
  const ready = checks.every((c) => c.ok);
  const go = () => Alert.alert(
    'Start the sprint?',
    `The clock starts now and runs for ${plannedDays(project)} days. The 4-week checklist is created and everyone checks in every Sunday.`,
    [{ text: 'Not yet', style: 'cancel' }, { text: 'Start sprint', onPress: async () => {
      setBusy(true);
      try { await startSprint(project.id); await actions.refresh(); success(); }
      catch (e) { warn(); Alert.alert('Couldn’t start the sprint', friendlyMessage(e)); }
      finally { setBusy(false); }
    } }],
  );
  return (
    <View className="gap-4 rounded-[16px] border border-line bg-surface p-5">
      <View><Text variant="section">{isOwner ? 'Ready to start your sprint?' : 'The sprint hasn’t started yet'}</Text>
        <Text variant="caption" className="mt-1">{isOwner ? `One thing first. The sprint is a ${plannedDays(project)}-day plan; the clock only starts when you press the button.` : `${ownerName} will start it once the team is ready. You’ll be told.`}</Text></View>
      <View className="gap-2.5">
        {checks.map((c) => (
          <PressableScale key={c.key} disabled haptic={false} to={0.98}>
            <View className="flex-row items-center gap-3">
              <View className={`h-6 w-6 items-center justify-center rounded-full ${c.ok ? 'bg-live' : 'border border-line'}`}>{c.ok ? <Check size={14} color={colors.onInk} strokeWidth={3} /> : <Circle size={10} color={colors.faint} />}</View>
              <Text variant="soft" className={`flex-1 text-[14.5px] ${c.ok ? '' : 'text-mute'}`}>{c.label}</Text>
            </View>
          </PressableScale>
        ))}
      </View>
      <Text variant="caption" className="text-[12.5px]">GitHub, Figma and Discord links are optional. {isOwner ? 'Add whichever your project uses from the workspace.' : ''}</Text>
      {isOwner ? <Button label={busy ? 'Starting…' : 'Start the sprint'} full disabled={!ready || busy} onPress={go} /> : null}
    </View>
  );
}
