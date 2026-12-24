import { Pencil, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';
import { Chip } from '@/components/ui/Chip';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { colors } from '@/theme';
import type { PastProject } from '@/types';

export function PastProjectCard({ item, onEdit, onDelete }: { item: PastProject; onEdit?: () => void; onDelete?: () => void }) {
  return (
    <View className="rounded-[16px] border border-line bg-surface p-5">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text variant="heading" className="text-[18px]">{item.name}</Text>
          <Text variant="caption" className="mt-0.5 text-[12px]">Self-reported · not verified</Text>
          <Text variant="meta" className="mt-0.5 text-ink">{[item.role, item.year].filter(Boolean).join(' · ')}</Text>
        </View>
        {onEdit && (
          <PressableScale to={0.92} onPress={onEdit} hitSlop={10}><Pencil size={16} color={colors.mute} /></PressableScale>
        )}
        {onDelete && (
          <PressableScale to={0.92} onPress={onDelete} hitSlop={10}><Trash2 size={16} color={colors.faint} /></PressableScale>
        )}
      </View>
      {item.summary ? <Text variant="soft" className="mt-2.5 text-[15px] leading-[21px]">{item.summary}</Text> : null}
      {item.tech.length > 0 && (
        <View className="mt-3 flex-row flex-wrap gap-1.5">{item.tech.map((t) => <Chip key={t} label={t} size="sm" />)}</View>
      )}
    </View>
  );
}
