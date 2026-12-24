import { BrandMark } from '@/components/BrandMark';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, GitBranch, Lock, Mail, User } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { auth } from '@/lib/auth';
import { useOAuthProviders } from '@/lib/authProviders';
import { success, warn } from '@/lib/haptics';
import { colors } from '@/theme';
import { usePage, usePageTitle } from '@/lib/layout';

type Mode = 'sign-in' | 'sign-up';
/** One @, no spaces, and a dot-separated domain with a real ending. (Supabase still does the final validation.) */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const FLOW = ['Discover projects', 'Apply to a role', 'Build together', 'Ship verified work', 'Showcase your contributions'];

/** Browser only: the first thing a visitor sees says what Assembly is, in one sentence and five steps. */
function WhatIsAssembly() {
  return (
    <View className="mt-8 gap-3">
      <Text variant="hero" className="text-[22px] leading-[27px]">Build real projects with real teams.</Text>
      <Text variant="soft" className="text-[15px] leading-[22px]">Assembly is where students and early engineers find a project that needs their skills, join the team, and ship work other people can verify.</Text>
      <View accessibilityRole={'list' as never} className="mt-1 flex-row flex-wrap gap-x-4 gap-y-2">
        {FLOW.map((f, i) => (
          <View key={f} accessibilityRole={'listitem' as never} className="flex-row items-center gap-2">
            <View className="h-5 w-5 items-center justify-center rounded-full bg-ink"><Text variant="caption" className="text-[11px] font-semibold text-white">{i + 1}</Text></View>
            <Text variant="strong" className="text-[13.5px]">{f}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Google's "G" as a drawing in the page's ink colour (not a text letter, so the button's visible text is just "Google"). Decorative. */
function GoogleMark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Path fill={colors.ink} d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09zM12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23zM5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62zM12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </Svg>
  );
}

/**
 * A real link to a legal page. In the browser it is an `<a href>` (reachable with Tab, opened with Enter, announced as a link, and
 * "open in new tab" works); the click is still handled in the app so the page does not reload. Phones keep a pressable word.
 */
function LegalLink({ to, children }: { to: '/legal/terms' | '/legal/privacy'; children: string }) {
  const web = { href: to } as object;   // `href` is a react-native-web prop that react-native's types do not know
  return (
    <Text
      variant="caption" className="text-[12px] font-semibold text-ink" accessibilityRole="link" {...web}
      onPress={(e) => { (e as { preventDefault?: () => void } | undefined)?.preventDefault?.(); router.push(to); }}
    >{children}</Text>
  );
}

/** Create account / Log in — one screen, one form. */
export default function SignIn() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('form');
  // Wide browser windows: the pitch on the left and the form on the right, so the whole page (form, both provider buttons, the
  // switch between log in and sign up) is visible without scrolling. Phones and narrow windows keep the single column.
  const { width } = useWindowDimensions();
  const split = Platform.OS === 'web' && width >= 900;
  usePageTitle('Sign in');
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'in' ? 'sign-in' : 'sign-up');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const providers = useOAuthProviders();
  const isUp = mode === 'sign-up';
  const icon = (I: typeof Mail) => <I size={18} color={colors.faint} />;

  const submit = async () => {
    const e: Record<string, string> = {};
    if (isUp && name.trim().length < 2) e.name = 'Enter your name.';
    if (!EMAIL.test(email.trim())) e.email = 'Enter a valid email address.';
    if (password.length < 6) e.password = 'Use at least 6 characters.';
    setErrors(e);
    setNotice(null);
    if (Object.keys(e).length) { warn(); return; }

    setBusy(true);
    const res = isUp ? await auth.signUp(name, email, password) : await auth.signIn(email, password);
    setBusy(false);
    if (!res.ok) { warn(); setErrors({ form: res.message }); return; }
    success();
    if (res.needsConfirmation) { setNotice('Check your inbox. If this email is new to Assembly, we sent a confirmation link (it can take a minute; look in spam too). If you already have an account, log in instead, or use “Forgot password?”.'); setMode('sign-in'); }
  };

  const forgot = async () => {
    if (!EMAIL.test(email.trim())) { setErrors({ email: 'Enter your email above, then tap “Forgot password?”.' }); warn(); return; }
    setBusy(true);
    const res = await auth.requestPasswordReset(email, Linking.createURL('reset-password'));
    setBusy(false);
    if (!res.ok) { warn(); setErrors({ form: res.message }); return; }
    setErrors({});
    setNotice('If an account exists for that email, a reset link is on its way. Open it on this device.');
  };

  // Browser: Google sends you back here with the sign-in in the address; finish it and clear it from the bar.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const { search, hash, pathname } = window.location;
    if (!/access_token=|[?&]code=|error_description=|[?&]error=/.test(search + hash)) return;
    const url = window.location.href;
    window.history.replaceState(null, '', pathname);
    setBusy(true);
    auth.finishOAuthReturn(url).then((r) => { if (!r.ok) { warn(); setErrors({ form: r.message }); } }).finally(() => setBusy(false));
  }, []);

  const social = async (go: () => Promise<{ ok: boolean; message?: string }>) => {
    setErrors({}); setNotice(null); setBusy(true);
    const res = await go();
    setBusy(false);
    if (!res.ok) { warn(); setErrors({ form: res.message ?? 'Something went wrong. Try again.' }); }
  };
  const google = () => social(() => auth.signInWithGoogle());
  const github = () => social(() => auth.signInWithGithub());


  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-bg">
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={[{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }, split ? { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 72, maxWidth: 1120, width: '100%', alignSelf: 'center' } : head]}>
        <View style={split ? { flex: 1, maxWidth: 460 } : undefined}>
        {router.canGoBack() ? (
          <PressableScale onPress={() => router.back()} hitSlop={8} to={0.92} accessibilityLabel="Back">
            <View className="h-10 w-10 justify-center"><ChevronLeft size={26} color={colors.ink} /></View>
          </PressableScale>
        ) : <View className="h-10" />}

        <View className="mb-4 flex-row items-center gap-2.5"><BrandMark size={36} /><Text variant="title" className="text-[20px] font-semibold tracking-tight">Assembly</Text></View>
        {Platform.OS === 'web' ? <WhatIsAssembly /> : null}
        </View>

        <View style={split ? { flex: 1, maxWidth: 440 } : undefined}>
        <Text variant="hero" className={`${split ? 'mt-0' : 'mt-10'} text-[26px] leading-[31px]`} accessibilityRole="header">{isUp ? 'Create your account' : 'Welcome back'}</Text>
        <Text variant="soft" className="mt-1.5 text-[14.5px]">{isUp ? 'Join the Assembly community' : 'Log in to pick up where you left off'}</Text>

        <View className={split ? 'mt-5 gap-3' : 'mt-7 gap-4'}>
          {isUp && <Field label="Full name" leftIcon={icon(User)} value={name} onChangeText={setName} placeholder="Full name" autoCapitalize="words" autoComplete="name" error={errors.name} />}
          <Field label="Email" leftIcon={icon(Mail)} value={email} onChangeText={setEmail} placeholder="Email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" error={errors.email} />
          <Field label="Password" leftIcon={icon(Lock)} value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off" textContentType="oneTimeCode" importantForAutofill="no" error={errors.password} onSubmitEditing={submit} returnKeyType="go" />

          {errors.form ? <View className="rounded-2xl border border-danger/30 bg-danger/10 p-4"><Text variant="strong" className="text-danger">{errors.form}</Text></View> : null}
          {notice ? <View className="rounded-2xl border border-live/30 bg-live/10 p-4"><Text variant="strong" className="text-live">{notice}</Text></View> : null}

          {!isUp ? (
            <PressableScale onPress={forgot} hitSlop={8} haptic={false} style={{ alignSelf: 'flex-end' }}><Text variant="strong" className="-mt-1 text-[13.5px] text-ink">Forgot password?</Text></PressableScale>
          ) : null}

          <Button label={busy ? 'Please wait…' : isUp ? 'Create Account' : 'Log In'} full disabled={busy} onPress={submit} />
          {isUp ? (
            <Text variant="caption" className="px-2 text-center text-[12px] leading-[17px]">
              By creating an account you agree to the{' '}
              <LegalLink to="/legal/terms">Terms</LegalLink>
              {' '}and{' '}
              <LegalLink to="/legal/privacy">Privacy Policy</LegalLink>.
            </Text>
          ) : null}
        </View>

        {providers.google || providers.github ? (
          <>
            <View className={`${split ? 'my-4' : 'my-6'} flex-row items-center gap-3`}>
              <View className="h-px flex-1 bg-line" /><Text variant="caption" className="text-[12.5px]">or continue with</Text><View className="h-px flex-1 bg-line" />
            </View>
            <View className={split ? 'flex-row gap-3' : 'gap-3'}>
              {providers.google ? (
                <PressableScale onPress={google} disabled={busy} to={0.97} accessibilityLabel="Continue with Google" style={split ? { flex: 1 } : undefined}>
                  <View className="h-[50px] flex-row items-center justify-center gap-2.5 rounded-[14px] border border-line bg-surface"><GoogleMark /><Text variant="strong" className="text-[15px]">Google</Text></View>
                </PressableScale>
              ) : null}
              {providers.github ? (
                <PressableScale onPress={github} disabled={busy} to={0.97} accessibilityLabel="Continue with GitHub" style={split ? { flex: 1 } : undefined}>
                  <View className="h-[50px] flex-row items-center justify-center gap-2.5 rounded-[14px] border border-line bg-surface"><GitBranch size={18} color={colors.ink} /><Text variant="strong" className="text-[15px]">GitHub</Text></View>
                </PressableScale>
              ) : null}
            </View>
          </>
        ) : null}

        <View className={`${split ? 'mt-0 pt-5' : 'mt-auto pt-8'} flex-row items-center justify-center gap-1.5`}>
          <Text variant="meta" className="text-[13.5px]">{isUp ? 'Already have an account?' : 'New to Assembly?'}</Text>
          <PressableScale onPress={() => { setMode(isUp ? 'sign-in' : 'sign-up'); setErrors({}); setNotice(null); }} hitSlop={10} haptic={false}>
            <Text variant="strong" className="text-[13.5px] text-ink">{isUp ? 'Log in' : 'Create account'}</Text>
          </PressableScale>
        </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
