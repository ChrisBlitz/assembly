import { useEffect, useRef, useState } from 'react';
import { ScrollView, Switch, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { select, success, warn } from '@/lib/haptics';
import { actions } from '@/lib/store';
import { GENERAL_KINDS, UPDATE_KINDS } from '@/lib/updateKinds';
import { colors } from '@/theme';
import type { UpdateKind } from '@/types';

const MAX = 500;
const URL_RE = /^https?:\/\/[^\s/$.?#][^\s/]*\.[^\s/]{2,}(\/\S*)?$/i;
const normalize = (v: string) => (v.trim() && !/^https?:\/\//i.test(v.trim()) ? `https://${v.trim()}` : v.trim());

/** Bottom-sheet composer for a dev-log entry: a type, the text, and an optional link (commit, CAD file, Figma, demo). */
export function UpdateSheet({ projectId, projectName, advanced = false, canAnnounce = false, visible, onClose }: {
  projectId: string; projectName: string; /** Show the update-type chips and link field. */ advanced?: boolean; /** Owner: show the "pin as announcement" switch. */ canAnnounce?: boolean; visible: boolean; onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<UpdateKind>('progress');
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [announce, setAnnounce] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Focus after the slide-in so the keyboard doesn't fight the animation.
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => input.current?.focus(), 320);
    return () => clearTimeout(t);
  }, [visible]);

  const trimmed = text.trim();
  const post = async () => {
    if (!trimmed || busy) return;
    if (link.trim() && !URL_RE.test(normalize(link))) { warn(); setLinkError('That doesn’t look like a valid link.'); return; }
    setBusy(true);
    try {
      await actions.postUpdate(projectId, trimmed, kind, link.trim() ? normalize(link) : undefined, announce && canAnnounce);
      success();
      setText(''); setLink(''); setKind('progress'); setLinkError(undefined); setAnnounce(false);
      onClose();
    } catch (e) {
      warn();
      Alert.alert('Couldn’t post update', friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const kinds = GENERAL_KINDS;

  return (
    <Sheet visible={visible} onClose={onClose} title="Post an update">
      <>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
          <Text variant="meta" className="-mt-2 mb-3">Public to everyone following {projectName}.</Text>
          {advanced ? (<><View className="mb-3 flex-row flex-wrap gap-2">
            {kinds.map((k) => (
              <Chip key={k} size="sm" label={UPDATE_KINDS[k].label} active={kind === k} onPress={() => { select(); setKind(k); }} />
            ))}
          </View>
          <Text variant="caption" className="mb-2">{UPDATE_KINDS[kind].hint}</Text></>) : null}
          <Text variant="strong" className="mb-0.5 text-[13px]">{kind === 'blocked' ? 'What is blocking you?' : 'What is the update?'}</Text>
          <Text variant="caption" className="mb-2">{kind === 'blocked' ? 'What is blocking you, and what would unblock it.' : 'What shipped, what you learned, what comes next.'}</Text>
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={MAX}
            placeholderTextColor={colors.faint}
            selectionColor={colors.ink}
            textAlignVertical="top"
            className="min-h-[110px] rounded-2xl border border-line bg-raised p-4 text-[16px] leading-[23px] text-ink"
          />
          {advanced ? <TextInput
            value={link}
            onChangeText={(v) => { setLink(v); setLinkError(undefined); }}
            placeholder="Link (optional)"
            placeholderTextColor={colors.faint}
            selectionColor={colors.ink}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            className={`mt-3 h-12 rounded-2xl border bg-raised px-4 text-[15px] text-ink ${linkError ? 'border-danger/60' : 'border-line'}`}
          /> : null}
          {advanced && linkError ? <Text variant="caption" className="mt-1.5 text-danger">{linkError}</Text> : null}
          {canAnnounce ? (
            <View className="mt-3 flex-row items-center justify-between rounded-2xl border border-line bg-raised px-4 py-3">
              <View className="flex-1 pr-3"><Text variant="strong" className="text-[14.5px]">Pin as announcement</Text><Text variant="caption" className="mt-0.5">Shows first, for the whole team</Text></View>
              <Switch value={announce} onValueChange={setAnnounce} trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line} />
            </View>
          ) : null}
        </ScrollView>
        <View className="mt-3 flex-row items-center justify-between">
          <Text variant="caption">{text.length}/{MAX}</Text>
          <View className="w-[140px]">
            <Button label={busy ? 'Posting…' : 'Post'} full disabled={!trimmed || busy} onPress={post} />
          </View>
        </View>
      </>
    </Sheet>
  );
}
