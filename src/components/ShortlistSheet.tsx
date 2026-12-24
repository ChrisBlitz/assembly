import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { listsHolding, useBuilderLists, useListActions } from '@/lib/shortlists';
import { colors } from '@/theme';

/** Save a builder to one or more of your private shortlists, or start a new one. */
export function ShortlistSheet({ visible, onClose, builderId, builderName }: { visible: boolean; onClose: () => void; builderId: string; builderName: string }) {
  const q = useBuilderLists(); const act = useListActions();
  const [name, setName] = useState(''); const [err, setErr] = useState<string | null>(null);
  const lists = q.data ?? []; const on = new Set(listsHolding(lists, builderId).map((l) => l.id));
  const toggle = (id: string) => { setErr(null); (on.has(id) ? act.remove : act.add).mutate({ listId: id, builderId } as never, { onError: (e) => setErr(friendlyMessage(e)) }); };
  const create = () => { setErr(null); act.create.mutate(name, { onSuccess: (id) => { setName(''); act.add.mutate({ listId: id, builderId }); }, onError: (e) => setErr(friendlyMessage(e)) }); };
  return (
    <Sheet visible={visible} onClose={onClose} title={`Save ${builderName}`}>
      <View style={{ gap: 12 }}>
        <Text variant="caption" className="text-[13px]">Shortlists are private. Only you can see them, and the people on them are not told.</Text>
        {lists.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{lists.map((l) => <Chip key={l.id} label={`${on.has(l.id) ? '✓ ' : ''}${l.name}`} active={on.has(l.id)} onPress={() => toggle(l.id)} />)}</View> : <Text variant="caption" className="text-[13px]">You have no lists yet. Name your first one below, for example “Backend people”.</Text>}
        <TextInput value={name} onChangeText={setName} maxLength={60} placeholder="New list name" placeholderTextColor={colors.faint} accessibilityLabel="New list name"
          style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 12, height: 44, fontSize: 14.5, color: colors.ink, backgroundColor: colors.surface }} />
        <Button label="Create list and save" variant="secondary" disabled={!name.trim() || act.create.isPending} onPress={create} />
        {err ? <Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{err}</Text> : null}
        <Button label="Done" onPress={onClose} />
      </View>
    </Sheet>
  );
}
