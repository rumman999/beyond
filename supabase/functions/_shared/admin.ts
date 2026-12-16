import { createClient, type User } from 'npm:@supabase/supabase-js@2';

// Service-role client: bypasses RLS. Only ever used inside Edge Functions.
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? '';
export const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** True when the request carries the scheduler's secret (set in Vault + function secrets by the deploy script). */
export function isCronRequest(req: Request): boolean {
  const expected = Deno.env.get('CRON_SECRET') ?? '';
  const got = req.headers.get('x-cron-secret') ?? '';
  if (expected.length < 32 || got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** The single allowlisted user, for scheduled jobs that run without a session. */
export async function allowedUser(): Promise<User | null> {
  const { data: cfg } = await admin.from('app_config').select('allowed_email').single();
  const allowed = (cfg?.allowed_email ?? '').toLowerCase();
  if (!allowed) return null;
  const { data: conn } = await admin.from('google_connections').select('user_id');
  for (const c of conn ?? []) {
    const { data } = await admin.auth.admin.getUserById(c.user_id);
    if ((data.user?.email ?? '').toLowerCase() === allowed) return data.user;
  }
  return null;
}

/** Verifies the caller's Supabase session and the single-user allowlist. */
export async function requireAllowedUser(req: Request): Promise<User> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Not signed in');
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Session expired, please sign in again');

  const { data: cfg } = await admin.from('app_config').select('allowed_email').single();
  const allowed = (cfg?.allowed_email ?? '').toLowerCase();
  if (!allowed || (data.user.email ?? '').toLowerCase() !== allowed) {
    throw new HttpError(403, 'This account is not allowed to use Beyond');
  }
  return data.user;
}
