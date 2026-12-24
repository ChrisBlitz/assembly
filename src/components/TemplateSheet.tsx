import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TEMPLATES, type ProjectTemplate } from '@/lib/templates';

const LEVEL = { Beginner: 'Beginner friendly', Intermediate: 'Intermediate', Advanced: 'Advanced', Any: '' } as const;

/** Optional starting points. Picking one only pre-fills the form — nothing is published or locked in. */
export function TemplateSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (t: ProjectTemplate) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Start from a template">
      <View className="gap-2.5">
        {TEMPLATES.map((t) => (
          <PressableScale key={t.id} onPress={() => onPick(t)} to={0.985}>
            <View className="rounded-2xl border border-line bg-raised p-4">
              <View className="flex-row items-center justify-between gap-3">
                <Text variant="strong" className="flex-1 text-[15.5px]">{t.name}</Text>
                <Text variant="caption" className="text-[12px]">{LEVEL[t.difficulty]}</Text>
              </View>
              <Text variant="meta" className="mt-0.5 text-[13.5px]">{t.blurb}</Text>
              <Text variant="caption" className="mt-2 text-[12px]" numberOfLines={1}>{t.roles.length} roles · {t.techStack.slice(0, 3).join(', ')}</Text>
            </View>
          </PressableScale>
        ))}
        <Text variant="caption" className="px-1 pb-1 pt-1">You can change everything before publishing, or skip this and start from scratch.</Text>
      </View>
    </Sheet>
  );
}
