// Called once right after Google sign-in: stores the Google refresh token in Vault.
import { admin, HttpError, requireAllowedUser } from '../_shared/admin.ts';
import { handle } from '../_shared/handler.ts';
import { refreshAccessToken, REQUIRED_SCOPES } from '../_shared/google/client.ts';

Deno.serve(handle(async (req) => {
  const user = await requireAllowedUser(req);
  const { refresh_token } = await req.json().catch(() => ({}));
  if (typeof refresh_token !== 'string' || refresh_token.length < 10) {
    throw new HttpError(400, 'Missing Google refresh token. Sign in with Google again.');
  }

  // Prove the token works and learn which permissions were actually granted.
  const { scopes } = await refreshAccessToken(refresh_token);
  const missing = REQUIRED_SCOPES.filter((s) => !scopes.includes(s));

  const { error } = await admin.rpc('svc_store_google_token', {
    p_user: user.id,
    p_email: user.email,
    p_scopes: scopes,
    p_refresh_token: refresh_token,
  });
  if (error) throw new HttpError(500, 'Could not save Google connection');

  return { connected: true, missing_scopes: missing };
}));
