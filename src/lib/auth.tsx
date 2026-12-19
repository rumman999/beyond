import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { appUrl, GOOGLE_SCOPES } from './config';
import { captureInvite, clearInvite, pendingInvite } from './invite';
import { supabase, supabaseConfigured } from './supabase';

captureInvite();

type AuthState = {
  session: Session | null;
  loading: boolean;
  /** Set when the Google token could not be stored (e.g. account not allowed). */
  connectError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [connectError, setConnectError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      // Google's refresh token is only present right after the Google redirect: hand it to the server once.
      if (event === 'SIGNED_IN' && next?.provider_refresh_token) {
        const refreshToken = next.provider_refresh_token;
        // Defer: calling Supabase inside this callback can deadlock the auth lock.
        setTimeout(async () => {
          const invite = pendingInvite();
          const { error } = await supabase.functions.invoke('google-connect', { body: { refresh_token: refreshToken, invite: invite ?? undefined } });
          setConnectError(error ? await readFunctionError(error) : null);
          if (!error && invite) clearInvite();
        }, 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const signIn = async () => {
    setConnectError(null);
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: appUrl('/'),
        scopes: GOOGLE_SCOPES,
        queryParams: { access_type: 'offline', prompt: 'consent' },
      },
    });
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{ session, loading, connectError, signIn, signOut }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Pulls the `{ error }` message out of a failed functions.invoke call. */
export async function readFunctionError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (body?.error) return String(body.error);
    } catch {
      /* fall through */
    }
  }
  return (error as Error).message ?? 'Something went wrong';
}
