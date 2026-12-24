import { TabSlot, Tabs } from 'expo-router/ui';
import { Platform, View } from 'react-native';
import { TabBar } from '@/components/TabBar';

export default function TabsLayout() {
  return (
    <Tabs className="flex-1 bg-bg">
      <View className="flex-1 bg-bg">
        <TabSlot style={Platform.OS === 'web' ? { flex: 1, minHeight: 0 } : undefined} />
      </View>
      <TabBar />
    </Tabs>
  );
}
