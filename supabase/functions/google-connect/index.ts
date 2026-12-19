// Called once right after Google sign-in: stores the Google refresh token in Vault.
import { admin, HttpError, roleOf, sessionUser } from '../_shared/admin.ts';
import { hashCode } from '../_shared/invites.ts';
import { handle } from '../_shared/handler.ts';
import { refreshAccessToken, REQUIRED_SCOPES } from '../_shared/google/client.ts';

Deno.serve(handle(async (req) => {
  const user = await sessionUser(req);
  const { refresh_token, invite } = await req.json().catch(() => ({}));
  // Not on the list yet: an invite link (one use, 48 h) lets this Google account in.
  if (!(await roleOf(user.email))) {
    const ok = typeof invite === 'string' && invite.length >= 20
      && (await admin.rpc('svc_redeem_invite', { p_hash: await hashCode(invite), p_email: user.email })).data === true;
    if (!ok) {
      throw new HttpError(403, typeof invite === 'string'
        ? 'This invite link has expired or was already used. Ask for a new one.'
        : 'This account is not allowed to use Beyond. Ask the owner for an invite link.');
    }
  }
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

  return { connected: true, missing_scopes: missing, role: await roleOf(user.email) };
}));
