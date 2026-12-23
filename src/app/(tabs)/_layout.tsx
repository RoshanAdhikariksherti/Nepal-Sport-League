import { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useTheme } from '@/theme/theme-context';
import { useUnreadCounts } from '@/hooks/use-unread-counts';
import { useLanguage } from '@/lib/i18n';

const tabIcons: Record<string, string> = {
  home: 'home',
  explore: 'compass',
  chats: 'chatbubbles',
  post: 'newspaper',
  profile: 'person-circle',
} as const;

export default function TabLayout() {
  const { colors, isDark } = useTheme();
  const { unreadMessages } = useUnreadCounts();
  const { language } = useLanguage();
  const tx = (en: string, ne: string) => (language === 'ne' ? ne : en);

  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        lazy: true,
        // Keep the global gradient visible while a lazy tab mounts, so switching
        // tabs does not flash the theme's solid background (dark purple) first.
        contentStyle: { backgroundColor: 'transparent' },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarBadgeStyle: {
          backgroundColor: colors.accent,
          color: colors.onPrimary,
          fontSize: 10,
          fontWeight: '700',
        },
        tabBarStyle: {
          backgroundColor: isDark ? colors.backgroundDeep : colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
        },
        tabBarIcon: ({ color, size }) => {
          const icon = tabIcons[route.name as keyof typeof tabIcons] ?? 'ellipse';
          return <Ionicons name={icon as any} size={size} color={color} />;
        },
      })}
    >
      <Tabs.Screen name="home" options={{ title: tx('Home', 'गृह') }} />
      <Tabs.Screen name="explore" options={{ title: tx('Discover', 'पत्ता लगाउनुहोस्') }} />
      <Tabs.Screen name="post" options={{ title: tx('Community', 'समुदाय') }} />
      <Tabs.Screen
        name="chats"
        options={{
          title: tx('Messages', 'सन्देशहरू'),
          tabBarBadge: unreadMessages > 0 ? (unreadMessages > 99 ? '99+' : unreadMessages) : undefined,
        }}
      />
      <Tabs.Screen name="profile" options={{ title: tx('Profile', 'प्रोफाइल') }} />
    </Tabs>
  );
}
