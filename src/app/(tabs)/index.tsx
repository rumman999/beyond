import { ChevronRight, Inbox, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CommandBar } from '@/components/CommandBar';
import { GoogleBanner } from '@/components/GoogleBanner';
import { InstallCard } from '@/components/InstallCard';
import { NavLink } from '@/components/NavLink';
import { Screen } from '@/components/Screen';
import { meetingTime, todayLocal, type DailyBrief, type MeetingPrep } from '@/lib/api';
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
  const [meetings, setMeetings] = useState<MeetingPrep[]>([]);
  const [brief, setBrief] = useState<DailyBrief | null>(null);

  const loadCount = useCallback(async () => {
    const { count } = await supabase.from('actions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    setWaiting(count ?? 0);
  }, []);

  useEffect(() => {
    loadCount();
    // Meetings with outside people from now to this time tomorrow (prepared by the 30-minute check).
    const now = Date.now();
    supabase.from('meeting_preps').select('event_id, summary, start_at, end_at, people, about')
      .gte('end_at', new Date(now).toISOString()).lte('start_at', new Date(now + 86_400_000).toISOString())
      .order('start_at').limit(4)
      .then(({ data }) => setMeetings((data ?? []) as MeetingPrep[]));
    supabase.from('briefs').select('content').eq('day', todayLocal()).maybeSingle()
      .then(({ data }) => setBrief((data?.content as DailyBrief) ?? null));
  }, [loadCount]);

  return (
    <Screen title={greeting()}>
      <GoogleBanner />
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

      {meetings.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Up next · meeting prep</h2>
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
            {meetings.map((m) => (
              <li key={m.event_id}>
                <NavLink href={`/meeting?id=${encodeURIComponent(m.event_id)}`} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky text-sky-ink">
                    <Users size={17} aria-hidden />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold text-ink">{m.summary}</span>
                    <span className="truncate text-xs text-ink-soft">
                      {meetingTime(m.start_at, m.end_at)} · {m.people.map((p) => p.name.split(' ')[0]).join(', ')}
                    </span>
                  </span>
                  <ChevronRight size={18} aria-hidden className="shrink-0 text-ink-soft" />
                </NavLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <NavLink href="/brief?tab=today" className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
        <span className="flex items-center text-xs font-semibold uppercase tracking-wide text-coral">
          <span className="flex-1">Morning brief</span>
          <ChevronRight size={16} aria-hidden className="text-ink-soft" />
        </span>
        <span className="line-clamp-3 text-sm leading-6 text-ink">
          {brief?.summary ?? (brief ? 'Today\'s meetings, emails and news are ready.' : 'Arrives every morning at 7:00 AM: meetings, emails to answer and news in your field.')}
        </span>
      </NavLink>
      <InstallCard />
    </Screen>
  );
}
