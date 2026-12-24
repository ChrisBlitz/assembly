import { router } from 'expo-router';
import { Check, ExternalLink, GitBranch } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { githubUsername, useGithub } from '@/lib/github';
import { select, success, warn } from '@/lib/haptics';
import { actions, useStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import { openUrl } from '@/lib/links';
import { usePage, usePageTitle } from '@/lib/layout';

/** GitHub Sync: link a GitHub username so teams can see your work. */
export default function GithubSync() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('form');
  const body = usePage('form', false);
  usePageTitle('GitHub');
  const me = useStore((s) => s.me);
  const linked = githubUsername(me.github);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const gh = useGithub(me.github);
  const featured = me.featuredRepos ?? [];
  const toggleFeatured = (name: string) => {
    const next = featured.includes(name) ? featured.filter((x) => x !== name) : [...featured, name];
    if (next.length > 3) { warn(); toast.show({ title: 'Up to 3 repositories', message: 'Remove one to add another.', tone: 'info' }); return; }
    select();
    actions.updateMe({ featuredRepos: next }).catch((e) => { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); });
  };

  const connect = async () => {
    const user = githubUsername(value);
    if (!user) { warn(); setError('Enter your GitHub username or profile link.'); return; }
    setBusy(true);
    try {
      await actions.updateMe({ github: `github.com/${user}` });
      success();
      toast.show({ title: 'GitHub link saved', message: `@${user}` });
      setValue('');
    } catch (e) { warn(); Alert.alert('Couldn’t save your link', friendlyMessage(e)); }
    finally { setBusy(false); }
  };
  const disconnect = () =>
    Alert.alert('Remove your GitHub link?', 'Your link will be removed from your profile.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove link', style: 'destructive', onPress: () => actions.updateMe({ github: undefined }).catch((e) => Alert.alert('Couldn’t disconnect', friendlyMessage(e))) },
    ]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-bg">
      <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-2">
        <BackButton />
        <Text variant="hero" className="mt-4 text-[26px] leading-[31px]">GitHub Sync</Text>
        <Text variant="soft" className="mt-1.5 text-[14.5px] leading-[21px]">Add your GitHub username so teams can see your public work on your profile. It is a link you give us, not verified.</Text>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 }, body]}>
        <View className="items-center py-6"><View className="h-[120px] w-[120px] items-center justify-center rounded-full border border-line bg-surface"><GitBranch size={56} color={colors.ink} /></View></View>

        {linked ? (
          <View className="gap-3">
            <View className="rounded-[16px] border border-line bg-surface p-4"><Text variant="caption">Linked as</Text><Text variant="heading" className="mt-1 text-[18px]">@{linked}</Text></View>
            <Button label="View on GitHub" variant="secondary" full icon={<ExternalLink size={16} color={colors.ink} />} onPress={() => openUrl(`https://github.com/${linked}`)} />
            <Button label="Remove link" variant="ghost" full onPress={disconnect} />

            {gh.data?.all.length ? (
              <View className="mt-4 gap-3">
                <View>
                  <Text variant="section" className="text-[17px]">Feature on your profile</Text>
                  <Text variant="meta" className="mt-0.5 text-[13px]">Pick up to 3 repositories. Without a pick, your most-starred repos are shown.</Text>
                </View>
                <View className="flex-row flex-wrap gap-2">
                  {gh.data.all.slice(0, 24).map((r) => (
                    <Chip key={r.name} label={r.name} tone="brand" active={featured.includes(r.name)} onPress={() => toggleFeatured(r.name)} />
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          <View className="gap-4">
            <Field label="GitHub username" leftIcon={<GitBranch size={18} color={colors.faint} />} value={value} onChangeText={(v) => { setValue(v); setError(undefined); }} placeholder="github.com/username" autoCapitalize="none" autoCorrect={false} error={error} onSubmitEditing={connect} returnKeyType="go" />
            <Button label={busy ? 'Saving…' : 'Save GitHub link'} full disabled={busy} onPress={connect} />
          </View>
        )}

        <View className="mt-8 gap-3">
          {['Shows your public repositories on your profile', 'Lets teams see your recent public activity'].map((t) => (
            <View key={t} className="flex-row items-center gap-3"><Check size={16} color={colors.ink} strokeWidth={3} /><Text variant="meta" className="text-[14px]">{t}</Text></View>
          ))}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
