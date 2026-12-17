import { useLocalSearchParams } from 'expo-router';
import { CalendarDays, ExternalLink, MapPin, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { Screen } from '@/components/Screen';
import { emailTime, meetingTime, type MeetingPrep, type PrepPerson } from '@/lib/api';
import { supabase } from '@/lib/supabase';

function lastContact(p: PrepPerson): string {
  if (!p.last_at) return 'No emails with them yet';
  const who = p.last_dir === 'to' ? 'You wrote' : 'They wrote';
  return `${who} ${emailTime(p.last_at)}${p.last_subject ? ` · ${p.last_subject}` : ''}`;
}

// Static export: the event id comes in as ?id=… rather than a dynamic route segment.
export default function Meeting() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [prep, setPrep] = useState<MeetingPrep | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!id) return;
    supabase.from('meeting_preps').select('*').eq('event_id', id).maybeSingle()
      .then(({ data }) => (data ? setPrep(data as MeetingPrep) : setMissing(true)));
  }, [id]);

  return (
    <Screen title={prep?.summary ?? 'Meeting prep'} back={{ href: '/', label: 'Home' }}>
      {missing ? (
        <Banner>This meeting prep is no longer available.</Banner>
      ) : !prep ? (
        <p className="text-sm text-ink-soft">Loading…</p>
      ) : (
        <>
          <div className="flex flex-col gap-2 text-sm text-ink">
            <p className="flex items-center gap-2">
              <CalendarDays size={16} aria-hidden className="shrink-0 text-sky-ink" />
              {meetingTime(prep.start_at, prep.end_at)}
            </p>
            {prep.location ? (
              <p className="flex items-center gap-2">
                <MapPin size={16} aria-hidden className="shrink-0 text-ink-soft" />
                <span className="truncate">{prep.location}</span>
              </p>
            ) : null}
          </div>

          {prep.about ? (
            <section className="flex flex-col gap-3 rounded-2xl border border-rose-line bg-rose p-4">
              <p className="whitespace-pre-line text-base leading-7 text-ink">{prep.about}</p>
              {prep.goals.length ? (
                <div className="flex flex-col gap-1.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-coral">Goals</h2>
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-6 text-ink">
                    {prep.goals.map((g) => <li key={g}>{g}</li>)}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : (
            <Banner>The AI note will be added on the next check (free daily limits were reached).</Banner>
          )}

          <section className="flex flex-col gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Who · {prep.people.length}</h2>
            <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
              {prep.people.map((p) => (
                <li key={p.email} className="flex flex-col gap-0.5 px-4 py-3">
                  <p className="truncate text-sm font-semibold text-ink">{p.name}</p>
                  <p className="truncate text-xs text-ink-soft">{p.email}</p>
                  <p className="truncate text-sm text-ink-soft">{lastContact(p)}</p>
                </li>
              ))}
            </ul>
          </section>

          {prep.link?.startsWith('https://') ? (
            <a
              href={prep.link}
              target="_blank"
              rel="noreferrer"
              className="flex h-11 w-fit items-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-ink"
            >
              <ExternalLink size={15} aria-hidden /> Open in Google Calendar
            </a>
          ) : null}
          {prep.model ? (
            <p className="flex items-center gap-1 text-xs text-ink-soft">
              <Sparkles size={12} aria-hidden /> Note by {prep.model}. Check details before you rely on them.
            </p>
          ) : null}
        </>
      )}
    </Screen>
  );
}
