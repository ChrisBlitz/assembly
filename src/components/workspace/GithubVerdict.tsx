import { BadgeCheck, CircleAlert } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { GITHUB_STATUS, type GithubStatus } from '@/lib/githubAuth';
import { colors } from '@/theme';

/** The server's GitHub check on one contribution: a clear yes, or what didn't match. */
export function GithubVerdict({ status, login, merged }: { status: GithubStatus; login?: string; merged?: boolean }) {
  const s = GITHUB_STATUS[status];
  const color = s.good ? colors.live : status === 'error' || status === 'unlinked' || status === 'not_github' ? colors.mute : colors.idea;
  const Icon = s.good ? BadgeCheck : CircleAlert;
  const detail = s.good ? `By @${login ?? 'their account'}${merged ? ', merged' : merged === false ? ', not merged yet' : ''}.` : s.detail;
  return (
    <View accessibilityLabel={`GitHub check: ${s.label}. ${detail}`} className="mt-0.5 flex-row items-start gap-1.5">
      <Icon size={14} color={color} style={{ marginTop: 2 }} />
      <Text variant="caption" className="flex-1 text-[12.5px] leading-[18px]">
        <Text variant="strong" style={{ color }} className="text-[12.5px]">{s.label}. </Text>{detail}
      </Text>
    </View>
  );
}
