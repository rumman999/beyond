import { Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AiBudgetCard } from '@/components/AiBudgetCard';
import { AppearanceCard } from '@/components/AppearanceCard';
import { NotificationsCard } from '@/components/NotificationsCard';
import { PeopleCard } from '@/components/PeopleCard';
import { TopicsCard } from '@/components/TopicsCard';
import { Card, Screen } from '@/components/Screen';
import { readFunctionError, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Check = { connected: boolean; email?: string; gmail?: string; calendar?: string; drive?: string };
type Language = 'en' | 'bn' | 'both';

const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'bn', label: 'Bangla' },
  { id: 'both', label: 'Both' },
];

export default function Settings() {
  const { session, connectError, signIn, signOut } = useAuth();
  const [check, setCheck] = useState<Check | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [language, setLanguage] = useState<Language>('en');
  const [saving, setSaving] = useState(false);

  const runCheck = async () => {
    setCheck(null);
    setCheckError(null);
    const { data, error } = await supabase.functions.invoke<Check>('google-check', { body: {} });
    if (error) setCheckError(await readFunctionError(error));
    else setCheck(data);
  };

  useEffect(() => {
    runCheck();
    supabase.from('settings').select('language').maybeSingle().then(({ data }) => {
      if (data?.language) setLanguage(data.language as Language);
    });
  }, []);

  const chooseLanguage = async (next: Language) => {
    setLanguage(next);
    setSaving(true);
    await supabase.from('settings').upsert({ user_id: session!.user.id, language: next, updated_at: new Date().toISOString() });
    setSaving(false);
  };

  const needsReconnect =
    checkError?.includes('reconnect') || checkError?.includes('not_connected') || check?.connected === false;

  return (
    <Screen title="Settings" back={{ href: '/more', label: 'More' }}>
      {connectError ? (
        <Card tone="rose">
          <p className="text-sm text-ink">Google connection failed: {connectError}</p>
        </Card>
      ) : null}

      <Card>
        <h2 className="text-base font-semibold text-ink">Google connections</h2>
        <p className="mt-1 text-sm text-ink-soft">{check?.email ?? session?.user.email}</p>
        <ul className="mt-3 flex flex-col gap-2">
          {(['gmail', 'calendar', 'drive'] as const).map((k) => {
            const v = check?.[k];
            const ok = v === 'ok';
            return (
              <li key={k} className="flex items-center justify-between text-sm">
                <span className="capitalize text-ink">{k === 'gmail' ? 'Gmail' : k}</span>
                <span className={ok ? 'font-medium text-ok' : 'text-ink-soft'}>
                  {check === null && !checkError ? 'Checking…' : ok ? 'Connected' : reasonLabel(v)}
                </span>
              </li>
            );
          })}
        </ul>
        {checkError && !needsReconnect ? <p className="mt-3 text-xs text-ink-soft">{checkError}</p> : null}
        {needsReconnect ? (
          <button
            type="button"
            onClick={signIn}
            className="mt-4 h-11 w-full rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press"
          >
            Reconnect Google
          </button>
        ) : (
          <button
            type="button"
            onClick={runCheck}
            className="mt-4 h-11 w-full rounded-xl border border-line text-sm font-medium text-ink"
          >
            Check again
          </button>
        )}
      </Card>

      <PeopleCard />

      <NotificationsCard />

      <TopicsCard />

      <AiBudgetCard />

      <Card>
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <Lock size={16} aria-hidden /> Approval rule
        </h2>
        <p className="mt-2 text-sm text-ink">Reading and drafting happen automatically.</p>
        <p className="text-sm text-ink">Sending, booking or moving anything always asks you first.</p>
        <p className="mt-2 text-xs text-ink-soft">This rule is fixed and enforced on the server.</p>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-ink">Language for briefs and drafts</h2>
        <div role="radiogroup" aria-label="Language" className="mt-3 grid grid-cols-3 gap-2">
          {LANGUAGES.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={language === l.id}
              onClick={() => chooseLanguage(l.id)}
              className={`h-11 rounded-xl text-sm font-medium ${
                language === l.id ? 'bg-ink text-bg' : 'border border-line bg-surface text-ink'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-soft">{saving ? 'Saving…' : 'The app itself stays in English.'}</p>
      </Card>

      <AppearanceCard />

      <button type="button" onClick={signOut} className="h-11 rounded-xl text-sm font-medium text-ink-soft">
        Sign out
      </button>
    </Screen>
  );
}

function reasonLabel(reason?: string): string {
  switch (reason) {
    case 'api_disabled':
      return 'API not enabled in Google Cloud';
    case 'missing_permission':
      return 'Permission not granted. Reconnect';
    case 'reconnect':
      return 'Reconnect needed';
    default:
      return 'Not connected';
  }
}
