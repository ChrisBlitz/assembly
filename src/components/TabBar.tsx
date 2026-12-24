import { router, usePathname } from 'expo-router';
import { TabList, TabTrigger } from 'expo-router/ui';
import { Bell, Home, LayoutGrid, Search, User } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui/Text';
import { select } from '@/lib/haptics';
import { useShell } from '@/lib/layout';
import { useNotifications } from '@/lib/notifications';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';

type IconType = typeof Home;
const INACTIVE = colors.faint;

// Route names stay as they were (`applications` is the Build / My Projects tab) so existing links keep working.
// `create` has no button of its own any more (it opens from Home and Build) but keeps its trigger so /create still works.
const TABS = [
  { name: 'index', href: '/', path: '/', label: 'Home', Icon: Home },
  { name: 'discover', href: '/discover', path: '/discover', label: 'Discover', Icon: Search },
  { name: 'applications', href: '/applications', path: '/applications', label: 'Build', Icon: LayoutGrid },
  { name: 'inbox', href: '/inbox', path: '/inbox', label: 'Inbox', Icon: Bell },
  { name: 'profile', href: '/profile', path: '/profile', label: 'Profile', Icon: User },
] as const;
const HIDDEN = [{ name: 'create', href: '/create' }] as const;

function TabButton({ label, Icon, focused, onPress, badge, count }: {
  label: string; Icon: IconType; focused: boolean; onPress: () => void; badge?: boolean; count?: number;
}) {
  const scale = useSharedValue(1);
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={count ? `${label}, ${count} unread` : badge ? `${label}, new` : label}
      aria-selected={focused}
      onPress={() => { select(); onPress(); }}
      onPressIn={() => (scale.value = withSpring(0.9, { damping: 20, stiffness: 420 }))}
      onPressOut={() => (scale.value = withSpring(1, { damping: 14, stiffness: 300 }))}
      className="h-full flex-1 items-center justify-center">
      <Animated.View style={[press, { alignItems: 'center' }]}>
        <View>
          <Icon size={22} color={focused ? colors.ink : INACTIVE} strokeWidth={1.7} />
          {count ? (
            <View className="absolute -top-1.5 left-3 h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1"><Text variant="caption" className="text-[10px] font-semibold leading-[12px] text-white">{count > 99 ? '99+' : count}</Text></View>
          ) : badge ? <View className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg bg-ink" /> : null}
        </View>
        <Text variant="caption" className={`mt-[3px] text-[12px] font-medium ${focused ? 'text-ink' : 'text-faint'}`}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

/** Five-tab bar: Home · Discover · Build · Inbox · Profile. */
export function TabBar() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const apps = useStore((s) => s.applications);
  const { unread } = useNotifications();
  const { wide } = useShell(); // browsers ≥768px use the sidebar instead (always false on phones)

  const pendingReview = (() => {
    const mine = new Set(projects.filter((p) => p.ownerId === me.id).map((p) => p.id));
    return apps.some((a) => mine.has(a.projectId) && a.status === 'pending');
  })();

  return (
    <>
      <TabList style={{ display: 'none' }}>
        {[...TABS, ...HIDDEN].map((t) => <TabTrigger key={t.name} name={t.name} href={t.href} />)}
      </TabList>
      {wide ? null : <View accessibilityRole="tablist" style={{ paddingBottom: Math.max(insets.bottom, 8), height: 58 + Math.max(insets.bottom, 8) }} className="flex-row border-t border-line bg-bg/95">
        {TABS.map((t) => (
          <TabButton key={t.name} label={t.label} Icon={t.Icon} focused={pathname === t.path}
            onPress={() => router.navigate(t.href)}
            badge={t.name === 'applications' ? pendingReview : undefined} count={t.name === 'inbox' ? unread : undefined} />
        ))}
      </View>}
    </>
  );
}
