import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { finishGithubLink } from '@/lib/githubAuth';
import { usePageTitle } from '@/lib/layout';
import { actions } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';

/**
 * Browser only: GitHub sends you back here (https://…/github-linked#access_token=…) after connecting. Finish the link
 * (store the refreshed session, record the proven account), then go back to Settings. The phone version just returns,
 * because the in-app browser sheet already handled the link.
 */
export default function GithubLinkedWeb() {
  // Mid-setup, go back to setup rather than Settings.
  const home = (() => { try { return window.sessionStorage.getItem('assembly.onboarding.step') ? '/' : '/edit-profile'; } catch { return '/edit-profile'; } })();
  usePageTitle('Connecting GitHub');
  const qc = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const url = window.location.href;
    // Drop the tokens from the address bar and history straight away.
    window.history.replaceState(null, '', window.location.pathname);
    finishGithubLink(url)
      .then(async (login) => {
        if (login) toast.show({ title: `Connected GitHub as @${login}` });
        await Promise.all([qc.invalidateQueries({ queryKey: ['github-account'] }), actions.refresh()]);
        router.replace(home);
      })
      .catch((e) => setProblem(e instanceof Error ? e.message : 'Couldn’t connect GitHub.'));
  }, [qc]);

  return (
    <View className="flex-1 items-center justify-center gap-4 bg-bg px-8">
      {problem ? (
        <>
          <Text variant="heading" className="text-[20px]">Couldn’t connect GitHub</Text>
          <Text variant="soft" className="max-w-[420px] text-center">{problem}</Text>
          <Button label={home === '/' ? 'Back to setup' : 'Back to settings'} variant="secondary" onPress={() => router.replace(home)} />
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.ink} />
          <Text variant="soft">Connecting your GitHub account…</Text>
        </>
      )}
    </View>
  );
}
