import { createClient } from '@supabase/supabase-js';

// Values come from .env.local (dev = developer's project; swapped at handover, see HANDOVER.md).
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && publishableKey);

export const supabase = createClient(url ?? 'http://localhost:54321', publishableKey ?? 'missing-publishable-key', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true, // Google OAuth redirect lands back on the web app
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  },
});
