import { GitBranch, PenTool } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { githubUsername } from '@/lib/github';
import { openUrl } from '@/lib/links';
import { figmaHandle, figmaLink, proofOfWork } from '@/lib/proofOfWork';
import { badgesOf, useBadges } from '@/lib/badges';
import { useTrust } from '@/lib/trust';
import { colors } from '@/theme';
import type { User } from '@/types';

/** What applicants have actually done on Assembly: sprints finished, how often they finish, and where their work lives. */
export function ProofOfWorkCard({ user }: { user: User }) {
  const { contributions } = useTrust();
  const { badges } = useBadges();
  const p = proofOfWork(user.id, contributions);
  const earned = user.passportVisible === false ? 0 : badgesOf(user.id, badges).length; // hidden on purpose by the owner of the badge
  const gh = githubUsername(user.github);
  const fg = figmaLink(user.figma);
  const Stat = ({ value, label }: { value: string; label: string }) => (
    <View className="flex-1 items-center rounded-2xl border border-line bg-surface py-3.5"><Text variant="title" className="text-[22px]">{value}</Text><Text variant="caption" className="mt-0.5 text-[12px]">{label}</Text></View>
  );
  return (
    <View className="gap-3">
      <View className="flex-row gap-2.5">
        <Stat value={String(p.sprints)} label={p.sprints === 1 ? 'Sprint completed' : 'Sprints completed'} />
        <Stat value={p.rate === null ? '—' : `${p.rate}%`} label="Completion rate" />
        {earned > 0 ? <Stat value={String(earned)} label={earned === 1 ? 'Verified badge' : 'Verified badges'} /> : null}
      </View>
      {p.rate === null ? <Text variant="caption">No finished sprints yet. This fills in as they ship or leave projects.</Text> : null}
      {gh || fg ? (
        <View className="flex-row flex-wrap gap-2">
          {gh ? <PressableScale onPress={() => openUrl(`https://github.com/${gh}`)} to={0.96}><View className="h-9 flex-row items-center gap-2 rounded-xl border border-line px-3.5"><GitBranch size={15} color={colors.mute} /><Text variant="strong" className="text-[13px]">{gh}</Text></View></PressableScale> : null}
          {fg ? <PressableScale onPress={() => openUrl(fg)} to={0.96}><View className="h-9 flex-row items-center gap-2 rounded-xl border border-line px-3.5"><PenTool size={15} color={colors.mute} /><Text variant="strong" className="text-[13px]">{figmaHandle(user.figma)}</Text></View></PressableScale> : null}
        </View>
      ) : null}
    </View>
  );
}
