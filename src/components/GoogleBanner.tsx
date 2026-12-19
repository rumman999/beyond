import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

// Shown when Google access has lapsed (revoked, password changed, or never connected).
// Until he reconnects, Beyond can't read mail, calendar or Drive.
export function GoogleBanner() {
  const { signIn, signOut, connectError } = useAuth();
  const [problem, setProblem] = useState<'reconnect' | 'missing' | null>(null);

  useEffect(() => {
    supabase.from('google_connections').select('last_error').maybeSingle().then(({ data, error }) => {
      if (error) return;
      if (!data) setProblem('missing');
      else if (/reconnect|invalid_grant|not_connected/.test(data.last_error ?? '')) setProblem('reconnect');
    });
  }, []);

  // Signed in with Google, but this account isn't allowed (no invite, or the link was used or expired).
  if (connectError && /not allowed|invite/i.test(connectError)) {
    return (
      <section role="alert" className="flex flex-col gap-3 rounded-2xl border border-rose-line bg-rose p-4">
        <p className="text-sm text-ink">{connectError}</p>
        <button type="button" onClick={signOut} className="h-11 rounded-xl border border-line bg-surface text-sm font-semibold text-ink">
          Sign out
        </button>
      </section>
    );
  }
  if (!problem) return null;
  return (
    <section role="alert" className="flex flex-col gap-3 rounded-2xl border border-rose-line bg-rose p-4">
      <p className="text-sm text-ink">
        {problem === 'missing'
          ? 'Google isn\'t connected yet. Connect it so Beyond can read your mail and calendar.'
          : 'Google asked you to sign in again. Until then Beyond can\'t check your mail, calendar or receipts.'}
      </p>
      <button type="button" onClick={signIn} className="h-11 rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press">
        {problem === 'missing' ? 'Connect Google' : 'Reconnect Google'}
      </button>
    </section>
  );
}
