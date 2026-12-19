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

/** Role of an email in the allowlist, or null when it isn't allowed. */
export async function roleOf(email: string | undefined | null): Promise<'owner' | 'member' | null> {
  if (!email) return null;
  const { data } = await admin.from('allowed_users').select('role').eq('email', email.toLowerCase()).maybeSingle();
  return (data?.role as 'owner' | 'member' | undefined) ?? null;
}

/**
 * The person a timer job runs for. The timers send { user_id } once per allowed, connected person;
 * without one (an old call) it falls back to the owner.
 */
export async function allowedUser(req?: Request): Promise<User | null> {
  const body = req ? await req.clone().json().catch(() => ({})) : {};
  let ids: string[];
  if (typeof body.user_id === 'string') ids = [body.user_id];
  else {
    const { data: conn } = await admin.from('google_connections').select('user_id');
    ids = (conn ?? []).map((c) => c.user_id as string);
  }
  for (const id of ids) {
    const { data } = await admin.auth.admin.getUserById(id);
    const role = await roleOf(data.user?.email);
    if (data.user && role && (typeof body.user_id === 'string' || role === 'owner')) return data.user;
  }
  return null;
}

/** The caller's Supabase user, from the session token (not yet checked against the allowlist). */
export async function sessionUser(req: Request): Promise<User> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Not signed in');
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Session expired, please sign in again');
  return data.user;
}

/** Verifies the caller's Supabase session and that their email is on the allowlist. */
export async function requireAllowedUser(req: Request): Promise<User> {
  const user = await sessionUser(req);
  if (!(await roleOf(user.email))) throw new HttpError(403, 'This account is not allowed to use Beyond. Ask the owner for an invite link.');
  return user;
}

/** Like requireAllowedUser, but only the owner. */
export async function requireOwner(req: Request): Promise<User> {
  const user = await sessionUser(req);
  if ((await roleOf(user.email)) !== 'owner') throw new HttpError(403, 'Only the owner can manage people');
  return user;
}
