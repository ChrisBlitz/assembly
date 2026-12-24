import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Wordmark } from '@/components/ui/LogoMark';
import { Text } from '@/components/ui/Text';
import { auth } from '@/lib/auth';
import { success, warn } from '@/lib/haptics';
import { recovery } from '@/lib/recovery';
import { parseRecoveryLink } from '@/lib/recoveryLink';
import { supabase } from '@/lib/supabase';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import { usePage, usePageTitle } from '@/lib/layout';

/** Opened by the link in the reset email. Signs the person in with the link's tokens, then asks for a new password. */
export default function ResetPassword() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('form');
  usePageTitle('Reset password');
  const [state, setState] = useState<'checking' | 'ready' | 'invalid'>('checking');
  const [problem, setProblem] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let alive = true;
    let resolved = false;
    // Fail closed: whatever happens to the link, the person is not left half signed in.
    const fail = async (message: string) => {
      recovery.end();
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      if (!alive) return;
      setProblem(message); setState('invalid');
    };
    const handle = async (url: string | null) => {
      const link = parseRecoveryLink(url);
      // Browser: take the one-time tokens out of the address bar and history once read.
      if (Platform.OS === 'web' && link.kind !== 'none') window.history.replaceState(null, '', window.location.pathname);
      if (link.kind !== 'none') resolved = true;
      if (link.kind === 'tokens') {
        // Marked BEFORE the tokens sign the person in, so the layout never treats them as an ordinary signed-in visitor
        // (that swap of screens is what used to throw them to Home before they could type a new password).
        recovery.begin();
        const { error: e } = await supabase.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken });
        if (!alive) return;
        if (e) await fail('That reset link has expired. Request a new one.'); else setState('ready');
      } else if (link.kind === 'error') await fail(link.message);
    };
    // A reload while choosing: the link is gone from the address, but the person is still mid-reset with a live session.
    const resume = async () => {
      if (!recovery.active()) return false;
      const { data } = await supabase.auth.getSession();
      if (!alive) return true;
      if (data.session) { resolved = true; setState('ready'); } else await fail('That reset link has expired. Request a new one.');
      return true;
    };
    Linking.getInitialURL().then(async (url) => { if (parseRecoveryLink(url).kind === 'none' && (await resume())) return; await handle(url); });
    const sub = Linking.addEventListener('url', (e) => handle(e.url));
    // No link at all (e.g. the screen was opened by hand) → don't leave it spinning.
    const t = setTimeout(() => { if (alive && !resolved) { setProblem('Open this screen from the link in your reset email.'); setState('invalid'); } }, 4000);
    return () => { alive = false; sub.remove(); clearTimeout(t); };
  }, []);

  const save = async () => {
    if (password.length < 6) { setError('Use at least 6 characters.'); warn(); return; }
    setBusy(true);
    const res = await auth.setNewPassword(password);
    setBusy(false);
    if (!res.ok) { setError(res.message); warn(); return; }
    success();
    toast.show({ title: 'Password updated', message: 'You’re signed in.', tone: 'success' });
    recovery.end(); // now an ordinary signed-in session
    router.replace('/');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-bg">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }, head]}>
        <Wordmark size={34} />
        <Text variant="hero" className="mt-10 text-[26px] leading-[31px]">{state === 'invalid' ? 'Link problem' : 'Choose a new password'}</Text>
        {state === 'checking' ? <Text variant="soft" className="mt-2 text-[14.5px]">Checking your link…</Text> : null}
        {state === 'invalid' ? (
          <View className="mt-4 gap-5">
            <Text variant="soft" className="text-[14.5px] leading-[21px]">{problem}</Text>
            <Button label="Back to log in" full onPress={() => { recovery.end(); router.replace('/sign-in?mode=in'); }} />
          </View>
        ) : null}
        {state === 'ready' ? (
          <View className="mt-6 gap-4">
            <Field label="New password" help="At least 6 characters." leftIcon={<Lock size={18} color={colors.faint} />} value={password} onChangeText={(v) => { setPassword(v); setError(undefined); }}
              secureTextEntry autoCapitalize="none" autoCorrect={false} error={error} />
            <Button label={busy ? 'Saving…' : 'Update password'} full disabled={busy} onPress={save} />
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
