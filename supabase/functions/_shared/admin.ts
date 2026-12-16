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
