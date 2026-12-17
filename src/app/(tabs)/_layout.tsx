import { Tabs } from 'expo-router';
import { CheckSquare, Home, MoreHorizontal, Sun, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme/colors';
import { PENDING_CHANGED } from '@/lib/api';

/** Items waiting for approval, refreshed every minute and when the app comes back to the front. */
function usePendingCount(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const load = () =>
      supabase.from('actions').select('id', { count: 'exact', head: true }).eq('status', 'pending')
        .then(({ count }) => setN(count ?? 0));
    load();
    const t = setInterval(load, 60_000);
    const onShow = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener(PENDING_CHANGED, load); // right after approve, skip or a new draft
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener(PENDING_CHANGED, load);
    };
  }, []);
  return n;
}

const icon = (Icon: typeof Home) =>
  function TabIcon({ color }: { color: unknown }) {
    return <Icon size={22} color={String(color ?? "currentColor")} strokeWidth={2} aria-hidden />;
  };

export default function TabsLayout() {
  const pending = usePendingCount();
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
      <Tabs.Screen name="approve" options={{
          title: 'Approve',
          tabBarIcon: icon(CheckSquare),
          tabBarBadge: pending ? (pending > 9 ? '9+' : pending) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.coral, color: '#fff', fontSize: 11 },
        }} />
      <Tabs.Screen name="brief" options={{ title: 'Brief', tabBarIcon: icon(Sun) }} />
      <Tabs.Screen name="track" options={{ title: 'Track', tabBarIcon: icon(TrendingUp) }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon(MoreHorizontal) }} />
    </Tabs>
  );
}
