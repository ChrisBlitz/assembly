import { Image } from 'expo-image';
import { View } from 'react-native';
import { Text } from './Text';
import { initials } from '@/lib/format';
import type { User } from '@/types';
import { colors } from '@/theme';

type AvatarUser = Pick<User, 'name' | 'hue'> & { avatarUrl?: string };

/** Profile photo when set, otherwise a tinted initials badge. */
export function Avatar({ user, size = 36 }: { user: AvatarUser; size?: number }) {
  if (user.avatarUrl) {
    return (
      <Image
        source={{ uri: user.avatarUrl }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.line }}
        contentFit="cover"
        transition={150}
        accessibilityLabel={`${user.name} profile photo`}
      />
    );
  }
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2,
        backgroundColor: `hsl(${user.hue}, 30%, 91%)`,
        borderWidth: 1, borderColor: `hsl(${user.hue}, 22%, 84%)`,
      }}
      className="items-center justify-center">
      <Text aria-hidden style={{ fontSize: size * 0.36, color: `hsl(${user.hue}, 40%, 28%)` }} className="font-semibold">
        {initials(user.name)}
      </Text>
    </View>
  );
}

export function AvatarStack({ users, size = 26, max = 4 }: { users: AvatarUser[]; size?: number; max?: number }) {
  const shown = users.slice(0, max);
  return (
    <View className="flex-row">
      {shown.map((u, i) => (
        <View key={i} style={{ marginLeft: i === 0 ? 0 : -size * 0.3, borderRadius: size, borderWidth: 2, borderColor: colors.surface }}>
          <Avatar user={u} size={size} />
        </View>
      ))}
    </View>
  );
}
