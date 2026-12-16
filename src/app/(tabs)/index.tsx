import { ChevronRight, Inbox } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CommandBar } from '@/components/CommandBar';
import { NavLink } from '@/components/NavLink';
import { Card, Screen } from '@/components/Screen';
import { supabase } from '@/lib/supabase';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Home() {
  const [waiting, setWaiting] = useState<number | null>(null);

  const loadCount = useCallback(async () => {
    const { count } = await supabase.from('actions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    setWaiting(count ?? 0);
  }, []);

  useEffect(() => {
    loadCount();
  }, [loadCount]);

  return (
    <Screen title={greeting()}>
      <CommandBar onChanged={loadCount} />

      {waiting ? (
        <NavLink
          href="/approve"
          className="flex items-center gap-3 rounded-2xl border border-rose-line bg-rose p-4 text-ink"
        >
          <Inbox size={20} aria-hidden className="text-coral" />
          <span className="flex-1 text-base font-medium">
            {waiting} {waiting === 1 ? 'thing waits' : 'things wait'} for your yes
          </span>
          <ChevronRight size={18} aria-hidden />
        </NavLink>
      ) : null}

      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-coral">Morning brief · 07:00</p>
        <p className="mt-2 text-sm text-ink-soft">Coming soon: today's meetings, emails to answer and news in your field.</p>
      </Card>
    </Screen>
  );
}
