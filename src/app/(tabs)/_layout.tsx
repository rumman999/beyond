import { Tabs } from 'expo-router';
import { CheckSquare, Home, MoreHorizontal, Sun, TrendingUp } from 'lucide-react';
import { colors } from '@/theme/colors';

const icon = (Icon: typeof Home) =>
  function TabIcon({ color }: { color: unknown }) {
    return <Icon size={22} color={String(color ?? "currentColor")} strokeWidth={2} aria-hidden />;
  };

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.coral,
        tabBarInactiveTintColor: colors.inkSoft,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon(Home) }} />
      <Tabs.Screen name="approve" options={{ title: 'Approve', tabBarIcon: icon(CheckSquare) }} />
      <Tabs.Screen name="brief" options={{ title: 'Brief', tabBarIcon: icon(Sun) }} />
      <Tabs.Screen name="track" options={{ title: 'Track', tabBarIcon: icon(TrendingUp) }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon(MoreHorizontal) }} />
    </Tabs>
  );
}
