import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import type { ApplicationStatus } from '@/types';
import { colors } from '@/theme';

const cfg: Record<ApplicationStatus, { label: string; color: string }> = {
  pending: { label: 'Pending', color: colors.idea },
  accepted: { label: 'Accepted', color: colors.live },
  declined: { label: 'Declined', color: colors.danger },
  expired: { label: 'Expired', color: colors.faint },
};

export function StatusBadge({ status }: { status: ApplicationStatus }) {
  const { label, color } = cfg[status];
  return (
    <View className="flex-row items-center gap-1.5 self-start">
      <View style={{ backgroundColor: color }} className="h-1.5 w-1.5 rounded-full" />
      <Text variant="strong" style={{ color }} className="text-[13px] font-medium">{label}</Text>
    </View>
  );
}
