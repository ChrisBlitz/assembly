import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import type { Project } from '@/types';

/** Top of a project page: a draft (only its owner sees it) or an archived project (kept for the record, closed to applications). */
export function ProjectStateBanner({ project, isOwner, busy, onPublish, onUnarchive }: { project: Project; isOwner: boolean; busy?: boolean; onPublish: () => void; onUnarchive: () => void }) {
  if (project.isDraft && isOwner) {
    return (
      <View accessibilityRole="summary" className="flex-row flex-wrap items-center gap-3 rounded-xl border border-line bg-raised px-4 py-3">
        <View className="min-w-[220px] flex-1 gap-0.5">
          <Text variant="strong" className="text-[14px]">Draft: only you can see this</Text>
          <Text variant="caption" className="text-[12.5px]">Nobody can find it or apply until you publish. Edit anything first if you like.</Text>
        </View>
        <Button label={busy ? 'Publishing…' : 'Publish project'} size="sm" disabled={busy} onPress={onPublish} />
      </View>
    );
  }
  if (project.archivedAt) {
    return (
      <View accessibilityRole="summary" className="flex-row flex-wrap items-center gap-3 rounded-xl border border-line bg-raised px-4 py-3">
        <View className="min-w-[220px] flex-1 gap-0.5">
          <Text variant="strong" className="text-[14px]">Archived</Text>
          <Text variant="caption" className="text-[12.5px]">{isOwner ? 'Hidden from Discover and closed to applications. The team’s work stays here as a record.' : 'This project is no longer active. Its work stays here as a record.'}</Text>
        </View>
        {isOwner ? <Button label="Un-archive" size="sm" variant="secondary" disabled={busy} onPress={onUnarchive} /> : null}
      </View>
    );
  }
  return null;
}
