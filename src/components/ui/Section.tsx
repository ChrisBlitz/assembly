import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './Text';

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  const [name, count] = title.split(' · ');
  return (
    <View className="mt-8 gap-3">
      <View className="flex-row items-center justify-between px-1">
        <View className="flex-row items-baseline gap-2">
          <Text variant="label">{name}</Text>
          {count ? <Text variant="label" className="text-ink">{count}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}
