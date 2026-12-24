import '@/global.css';
import '@/theme/webTokens'; // browser only: applies the web design's tokens before anything reads them
import { applyPageZoom } from '@/lib/pageZoom';
import { AppFrame } from '@/components/AppFrame';
import { CardExpandOverlay } from '@/components/CardExpandOverlay';
import { CopilotDock } from '@/components/CopilotDock';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query';
import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold, useFonts } from '@expo-google-fonts/geist';
import { GeistMono_400Regular, GeistMono_500Medium } from '@expo-google-fonts/geist-mono';
import { DefaultTheme, Stack, ThemeProvider, router } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import { GestureRoot } from '@/components/GestureRoot';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NetworkBanner } from '@/components/NetworkBanner';
import { NotificationWatcher } from '@/components/NotificationWatcher';
import { ToastHost } from '@/components/ToastHost';
import { Button } from '@/components/ui/Button';
import { ListSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { DialogHost } from '@/lib/alert';
import { AuthProvider, useSession } from '@/lib/auth';
import { useRecovering } from '@/lib/recovery';
import { StoreProvider, useStoreStatus } from '@/lib/store';
import { PresenceProvider } from '@/lib/presence';
import { colors } from '@/theme';
import { extraFonts } from '@/lib/webFonts';
import { onNotificationTap, setupNotificationHandler, syncPushToken } from '@/lib/push';
import { reportError } from '@/lib/errorReport';

applyPageZoom(); // browser only (no-op on phones): large windows are drawn 25% bigger

// Let React Query pause/resume fetching with the device's connectivity.
// Coming back to the app counts as "focus", so stale data refreshes instead of waiting for a pull.
focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (s) => handleFocus(s === 'active'));
  return () => sub.remove();
});
onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false)));

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg, card: colors.bg, border: colors.line, primary: colors.ink, text: colors.ink },
};

/** First-load placeholder: the Explore layout, pulsing. Falls back to a retry card on failure. */
function Splash({ error, onRetry }: { error?: Error | null; onRetry?: () => void }) {
  const insets = useSafeAreaInsets();
  if (error) {
    return (
      <View className="flex-1 items-center justify-center bg-bg px-8">
        <Text variant="heading" className="text-[20px]">Couldn’t load your data</Text>
        <Text variant="soft" className="mb-6 mt-2 text-center">{error.message}</Text>
        <Button label="Try again" onPress={onRetry} />
      </View>
    );
  }
  return (
    <ScrollView scrollEnabled={false} className="flex-1 bg-bg" contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20 }}>
      <Skeleton height={38} width={150} radius={10} />
      <Skeleton height={16} width={230} radius={8} style={{ marginTop: 10, marginBottom: 20 }} />
      <Skeleton height={52} radius={16} />
      <View className="mb-6 mt-5 flex-row gap-2.5">
        <Skeleton height={40} width={104} radius={20} />
        <Skeleton height={40} width={80} radius={20} />
        <Skeleton height={40} width={72} radius={20} />
      </View>
      <ListSkeleton count={3} />
    </ScrollView>
  );
}

/** Catches render crashes anywhere below the root (Expo Router picks this export up). */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  useEffect(() => { reportError(error); }, [error]);
  return (
    <View className="flex-1 items-center justify-center bg-bg px-8">
      <Text variant="heading" className="text-[20px]">Something broke</Text>
      <Text variant="soft" className="mb-6 mt-2 text-center">
        The app hit an unexpected problem. Your data is safe.{__DEV__ ? `\n\n${error.message}` : ''}
      </Text>
      <Button label="Reload screen" onPress={retry} />
    </View>
  );
}

setupNotificationHandler();

function Navigator() {
  const { session: signedIn, loading } = useSession();
  // Arrived from a password-reset link: not "signed in" as far as screens go until a new password is saved (see lib/recovery.ts).
  const recovering = useRecovering();
  const session = recovering ? null : signedIn;
  const store = useStoreStatus();

  // Once someone is signed in and set up: keep this phone's push token current (never prompts), and open the
  // notifications list when a push is tapped. (Hooks must stay above the early returns below.)
  const uid = session?.user.id;
  useEffect(() => {
    if (!uid || store.needsOnboarding) return;
    syncPushToken();
    return onNotificationTap(() => router.push('/notifications'));
  }, [uid, store.needsOnboarding]);

  if (loading) return <Splash />;
  if (session && !store.ready) return <Splash error={store.error} onRetry={store.retry} />;

  return (
    <>
    {session && <NotificationWatcher />}
    {/* Live "who's online" for chats and the team discussion (Realtime Presence). */}
    <PresenceProvider userId={session && !store.needsOnboarding ? session.user.id : null}>
    {/* Phones: just the screens. Browsers: adds the desktop sidebar beside them (AppFrame.web.tsx). */}
    <AppFrame enabled={!!session && !store.needsOnboarding}>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={!!session && store.needsOnboarding}>
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !store.needsOnboarding}>
        <Stack.Screen name="(tabs)" />
        {/* Opened from a card, the page grows out of it (CardExpandOverlay) instead of sliding in. */}
        <Stack.Screen name="project/[id]" options={({ route }) => ((route.params as { from?: string } | undefined)?.from === 'card' ? { animation: 'none', gestureEnabled: false } : {})} />
        <Stack.Screen name="edit-project/[id]" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="shipped" />
        <Stack.Screen name="u/[id]" />
        <Stack.Screen name="apply/[id]" />
        <Stack.Screen name="requests" />
        <Stack.Screen name="github-sync" />
        <Stack.Screen name="library" />
        <Stack.Screen name="progress" />
        <Stack.Screen name="workspace/[id]" />
        <Stack.Screen name="showcase/[id]" />
        <Stack.Screen name="applicant/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="edit-profile" options={{ presentation: 'modal' }} />
        <Stack.Screen name="github-linked" options={{ animation: 'none' }} />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="invites" />
        <Stack.Screen name="moderation" />
        <Stack.Screen name="shortlists" />
        <Stack.Screen name="create-copilot" />
      </Stack.Protected>
      {/* Reachable signed in or out: the reset email link lands here. */}
      <Stack.Screen name="reset-password" options={{ animation: 'fade' }} />
      <Stack.Screen name="legal/[doc]" />
      {/* Public, opt-in pages (migration 058): open signed in or out. */}
      <Stack.Screen name="b/[handle]" />
      <Stack.Screen name="built/[id]" />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)/welcome" />
        <Stack.Screen name="(auth)/sign-in" />
      </Stack.Protected>
    </Stack>
    </AppFrame>
    </PresenceProvider>
    {/* Reads the store, so only once signed in (the splash above holds until the store is ready). */}
    {session ? <CardExpandOverlay /> : null}
    {session && !store.needsOnboarding && store.ready ? <CopilotDock /> : null}
    </>
  );
}

export default function RootLayout() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );
  // Geist is bundled with the app, so this resolves almost instantly; a failed load falls back to the system font.
  const [fontsLoaded, fontError] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold, GeistMono_400Regular, GeistMono_500Medium, ...extraFonts });
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <GestureRoot style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={client}>
          <AuthProvider>
            <StoreProvider>
              <ThemeProvider value={theme}>
                <StatusBar style="dark" />
                <Navigator />
                <NetworkBanner />
                <ToastHost />
                <DialogHost />
              </ThemeProvider>
            </StoreProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureRoot>
  );
}
