import { useAuth } from '@/lib/auth';
import { pendingInvite } from '@/lib/invite';
import { supabaseConfigured } from '@/lib/supabase';

export function SignIn() {
  const { signIn } = useAuth();
  return (
    <main className="safe-top mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 px-6">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold uppercase tracking-wide text-coral">Beyond</p>
        <h1 className="text-4xl font-bold tracking-tight text-ink">Your day, handled.</h1>
        <p className="text-base text-ink-soft">
          Briefings, drafted replies and follow-ups from your Gmail, Calendar and Drive. Nothing is sent without your tap.
        </p>
      </div>
      {pendingInvite() ? (
        <p className="rounded-xl border border-rose-line bg-rose p-4 text-sm text-ink">
          You’ve been invited to Beyond. Continue with the Google account you want to use it with.
        </p>
      ) : null}
      {supabaseConfigured ? (
        <button
          type="button"
          onClick={signIn}
          className="h-12 rounded-xl bg-coral text-base font-semibold text-white hover:bg-coral-press"
        >
          Continue with Google
        </button>
      ) : (
        <p className="rounded-xl border border-rose-line bg-rose p-4 text-sm text-ink">
          Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local.
        </p>
      )}
      <p className="text-xs text-ink-soft">
        Google may show an “unverified app” screen. Choose Advanced → Go to Beyond to continue.
      </p>
    </main>
  );
}
