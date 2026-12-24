import { router, Stack } from 'expo-router';
import { SearchX } from 'lucide-react-native';
import { View } from 'react-native';
import { EmptyState } from '@/components/ui/EmptyState';
import { usePageTitle } from '@/lib/layout';

/** A link to a page that doesn't exist (a mistyped or old address, or a deleted project's old URL). */
export default function NotFound() {
  usePageTitle('Page not found');
  return (
    <View className="flex-1 items-center justify-center bg-bg px-6">
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ width: '100%', maxWidth: 440 }}>
        <EmptyState icon={SearchX} title="Page not found" body="This link doesn’t go anywhere. It may be mistyped, or the page was removed."
          actionLabel="Go to Home" onAction={() => router.replace('/')} />
      </View>
    </View>
  );
}
