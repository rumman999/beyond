import { admin, HttpError } from '../admin.ts';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export const REQUIRED_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.file',
];

/** Exchanges a refresh token for a short-lived access token. */
export async function refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; scopes: string[] }> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const body = await res.json();
  if (!res.ok) {
    // invalid_grant = revoked, or expired (Testing-mode apps expire tokens after 7 days)
    throw new HttpError(409, body.error === 'invalid_grant' ? 'google_reconnect_needed' : `google_token_error: ${body.error}`);
  }
  return { accessToken: body.access_token, scopes: String(body.scope ?? '').split(' ').filter(Boolean) };
}

/** Access token for the stored connection of this user. */
export async function getAccessToken(userId: string): Promise<string> {
  const { data: refreshToken, error } = await admin.rpc('svc_get_google_token', { p_user: userId });
  if (error) throw new HttpError(500, 'Could not read Google connection');
  if (!refreshToken) throw new HttpError(409, 'google_not_connected');
  try {
    const { accessToken } = await refreshAccessToken(refreshToken as string);
    await admin.from('google_connections').update({ last_ok_at: new Date().toISOString(), last_error: null }).eq('user_id', userId);
    return accessToken;
  } catch (e) {
    await admin.from('google_connections').update({ last_error: (e as Error).message }).eq('user_id', userId);
    throw e;
  }
}

/** Small fetch wrapper for Google REST APIs. */
export async function gfetch<T = unknown>(accessToken: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new HttpError(res.status === 401 ? 409 : 502, `google_api_${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}
