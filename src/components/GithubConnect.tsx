import { BadgeCheck, GitPullRequest } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useGithubCapability } from '@/lib/authProviders';
import { connectGithub, disconnectGithub, useGithubAccount, useRefreshGithubAccount } from '@/lib/githubAuth';
import { success, warn } from '@/lib/haptics';
import { actions } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';

/**
 * Connect GitHub with OAuth. Once connected, GitHub links in your check-ins can be checked against GitHub itself
 * (your pull request, in the project's repo, after you joined), and your real PRs and commits show on the team.
 */
/** `big` is the website's setup step, where connecting is the whole point of the page: a large panel with a full-width button. */
export function GithubConnect({ userId, onLogin, big }: { userId: string; onLogin?: (login: string) => void; big?: boolean }) {
  const available = useGithubCapability('connect');
  const canVerify = useGithubCapability('verify');
  const account = useGithubAccount(userId);
  const refresh = useRefreshGithubAccount();
  const [busy, setBusy] = useState(false);
  const login = account.data?.login;
  const [err, setErr] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true); setErr(null);
    try {
      const l = await connectGithub();
      if (!l) { if (big) setErr('GitHub sign-in was closed before it finished. Nothing was connected.'); return; }
      success(); toast.show({ title: `Connected GitHub as @${l}` });
      onLogin?.(l);
      await Promise.all([refresh(userId), actions.refresh()]);
    } catch (e) { warn(); const m = e instanceof Error ? e.message : 'Try again in a moment.'; if (big) setErr(m); else Alert.alert('Couldn’t connect GitHub', m); }
    finally { setBusy(false); }
  };
  const disconnect = () => Alert.alert('Disconnect GitHub?', 'Your check-ins will no longer be checked against GitHub.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Disconnect', style: 'destructive', onPress: async () => {
      setBusy(true);
      try { await disconnectGithub(); await refresh(userId); } catch (e) { Alert.alert('Couldn’t disconnect', e instanceof Error ? e.message : ''); }
      finally { setBusy(false); }
    } },
  ]);

  // Verification is switched off for this project: a button that can only fail is not shown. A person who already connected keeps their panel (and Disconnect).
  if (!available && !login) return null;

  if (big) {
    return (
      <View className={`gap-6 rounded-2xl border bg-surface p-7 ${login ? 'border-live' : 'border-line'}`} accessibilityLabel={login ? `GitHub connected as ${login}` : 'GitHub not connected'}>
        <View className="flex-row items-center gap-5">
          <View className="h-[64px] w-[64px] items-center justify-center rounded-[16px] bg-ink"><GitPullRequest size={30} color={colors.onInk} /></View>
          <View className="flex-1 gap-1.5">
            {account.isLoading ? <ActivityIndicator color={colors.mute} /> : login ? (
              <View className="flex-row items-center gap-2"><Text variant="strong" className="text-[24px] font-semibold">@{login}</Text><BadgeCheck size={22} color={colors.live} /><Text variant="meta" className="ml-1 text-live">Connected</Text></View>
            ) : <Text variant="strong" className="text-[24px] font-semibold">Connect GitHub</Text>}
            <Text variant="caption" className="text-[15px] leading-[21px]">
              {login ? (canVerify ? 'Verified with GitHub. Your PR and commit links can be checked automatically.' : 'Connected to GitHub. Checking your pull request links is not available yet.') : (canVerify ? 'Prove which GitHub account is yours, so your pull requests count as verified work.' : 'Prove which GitHub account is yours. Checking pull requests against GitHub is not available yet.')}
            </Text>
          </View>
        </View>
        {err ? <Text variant="caption" className="text-[14px] text-danger" accessibilityRole="alert">{err} You can try again, or skip this and connect later from Settings.</Text> : null}
        {login ? (
          <PressableScale onPress={disconnect} disabled={busy} to={0.985} style={{ alignSelf: 'stretch', opacity: busy ? 0.4 : 1 }}>
            <View className="h-[52px] items-center justify-center rounded-xl border border-line bg-surface"><Text variant="strong" className="text-[15px]">Disconnect</Text></View>
          </PressableScale>
        ) : (
          <PressableScale onPress={connect} disabled={busy} to={0.985} style={{ alignSelf: 'stretch', opacity: busy ? 0.4 : 1 }}>
            <View className="h-[56px] flex-row items-center justify-center gap-3 rounded-xl bg-ink"><GitPullRequest size={20} color={colors.onInk} /><Text variant="strong" className="text-[18px] font-semibold text-white">{busy ? 'Opening GitHub…' : err ? 'Try again' : 'Connect with GitHub'}</Text></View>
          </PressableScale>
        )}
      </View>
    );
  }

  return (
    <View className="gap-3 rounded-2xl border border-line bg-surface p-4" accessibilityLabel={login ? `GitHub connected as ${login}` : 'GitHub not connected'}>
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-ink"><GitPullRequest size={20} color={colors.onInk} /></View>
        <View className="flex-1 gap-0.5">
          {account.isLoading ? <ActivityIndicator color={colors.mute} /> : login ? (
            <View className="flex-row items-center gap-1.5"><Text variant="strong" className="text-[15px] font-semibold">@{login}</Text><BadgeCheck size={16} color={colors.live} /></View>
          ) : <Text variant="strong" className="text-[15px] font-semibold">Connect GitHub</Text>}
          <Text variant="caption" className="text-[13px] leading-[18px]">
            {login ? (canVerify ? 'Verified with GitHub. Your PR and commit links can be checked automatically.' : 'Connected to GitHub. Checking your pull request links is not available yet.') : (canVerify ? 'Prove which GitHub account is yours, so your pull requests count as verified work.' : 'Prove which GitHub account is yours. Checking pull requests against GitHub is not available yet.')}
          </Text>
        </View>
      </View>
      <View className="self-start">
        {login ? <Button label="Disconnect" size="sm" variant="secondary" onPress={disconnect} disabled={busy} />
          : <Button label={busy ? 'Opening GitHub…' : 'Connect with GitHub'} size="sm" onPress={connect} disabled={busy} />}
      </View>
    </View>
  );
}
