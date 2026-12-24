import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { select, success, warn } from '@/lib/haptics';
import { actions } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import type { User } from '@/types';

const MAX = 240;

/** Peer review: vouch for a teammate's work on this project, with the skills you actually saw. */
export function VouchSheet({ projectId, projectName, target, role, visible, onClose }: {
  projectId: string; projectName: string; target: User | undefined; role?: string; visible: boolean; onClose: () => void;
}) {
  const [skills, setSkills] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (visible) { setSkills([]); setComment(''); } }, [visible, target?.id]);
  if (!target) return null;

  const options = [...new Set([...(role ? [role] : []), ...target.skills])].slice(0, 12);
  const toggle = (s: string) => { select(); setSkills((l) => (l.includes(s) ? l.filter((x) => x !== s) : l.length < 4 ? [...l, s] : l)); };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await actions.vouch(projectId, target.id, skills, comment.trim());
      success();
      toast.show({ title: `You vouched for ${target.name}`, message: projectName });
      onClose();
    } catch (e) {
      warn();
      Alert.alert('Couldn’t vouch', friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={`Vouch for ${target.name.split(' ')[0]}`}>
      <>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 440 }} showsVerticalScrollIndicator={false}>
          <View className="mb-4 flex-row items-center gap-3 rounded-2xl border border-line bg-raised p-3.5">
            <Avatar user={target} size={40} />
            <View className="flex-1">
              <Text variant="strong">{target.name}</Text>
              <Text variant="caption" className="mt-0.5">{role ?? target.headline} · {projectName}</Text>
            </View>
          </View>
          <Text variant="meta" className="mb-3">Only vouch for work you saw first-hand. Vouches are public and permanent on their profile.</Text>

          <View className="mb-2 flex-row items-baseline justify-between">
            <Text variant="label">What did they do well?</Text>
            <Text variant="caption">{skills.length}/4</Text>
          </View>
          <View className="mb-5 flex-row flex-wrap gap-2">
            {options.map((s) => <Chip key={s} label={s} size="sm" active={skills.includes(s)} onPress={() => toggle(s)} />)}
          </View>

          <Text variant="label" className="mb-0.5">One line · optional</Text>
          <Text variant="caption" className="mb-2">What this person did that was worth noting.</Text>
          <TextInput
            value={comment}
            onChangeText={setComment}
            multiline
            maxLength={MAX}
            placeholderTextColor={colors.faint}
            selectionColor={colors.ink}
            textAlignVertical="top"
            className="min-h-[84px] rounded-2xl border border-line bg-raised p-4 text-[15px] leading-[22px] text-ink"
          />
          <Text variant="caption" className="mt-1.5 text-right">{comment.length}/{MAX}</Text>
        </ScrollView>
        <View className="mt-3"><Button label={busy ? 'Saving…' : 'Vouch'} full disabled={busy || (skills.length === 0 && !comment.trim())} onPress={submit} /></View>
      </>
    </Sheet>
  );
}
