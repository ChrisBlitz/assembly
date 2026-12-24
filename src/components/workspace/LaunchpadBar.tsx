import { router } from 'expo-router';
import { GitBranch, MessagesSquare, PenTool, Plus, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { openUrl } from '@/lib/links';
import { launchpadLinks } from '@/lib/sprint';
import { colors } from '@/theme';
import type { Project } from '@/types';

const ICON: Record<string, LucideIcon> = { github: GitBranch, figma: PenTool, chat: MessagesSquare };

/** The tools the team works in. Only the ones that were added are shown, since a project uses whichever it needs. Assembly never replaces them. */
export function LaunchpadBar({ project, isOwner }: { project: Project; isOwner: boolean }) {
  const links = launchpadLinks(project);
  const edit = () => router.push(`/edit-project/${project.id}`);
  if (links.length === 0) {
    if (!isOwner) return null;
    return (
      <PressableScale onPress={edit} to={0.97} accessibilityLabel="Add tool links">
        <View accessibilityLabel="Launchpad" className="flex-row items-center gap-3 rounded-[18px] border border-dashed border-line px-4 py-3.5">
          <View className="h-9 w-9 items-center justify-center rounded-xl bg-raised"><Plus size={18} color={colors.mute} /></View>
          <View className="flex-1"><Text variant="strong" className="text-[14px]">Add your tools</Text><Text variant="caption" className="text-[12.5px]">GitHub, Figma or Discord. All optional.</Text></View>
        </View>
      </PressableScale>
    );
  }
  return (
    <View accessibilityLabel="Launchpad" className="gap-2">
      <View className="flex-row gap-2.5">
        {links.map(({ key, label, url }) => {
          const Icon = ICON[key];
          return (
            <View key={key} className="flex-1">
              <PressableScale onPress={() => openUrl(url)} to={0.95} accessibilityLabel={`Open ${label}`}>
                <View className="items-center gap-2 rounded-[18px] border border-line bg-surface py-4">
                  <View className="h-11 w-11 items-center justify-center rounded-2xl bg-ink/5"><Icon size={21} color={colors.ink} /></View>
                  <Text variant="strong" className="text-[12.5px]">{label}</Text>
                </View>
              </PressableScale>
            </View>
          );
        })}
      </View>
      {isOwner ? <PressableScale onPress={edit} haptic={false} hitSlop={8} accessibilityLabel="Edit tool links"><Text variant="strong" className="self-end text-[12.5px] text-ink">Edit links</Text></PressableScale> : null}
    </View>
  );
}
