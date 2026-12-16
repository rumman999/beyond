// Settings screen: checks that Gmail, Calendar and Drive each answer with the stored connection.
import { admin, requireAllowedUser } from '../_shared/admin.ts';
import { handle } from '../_shared/handler.ts';
import { gfetch, getAccessToken } from '../_shared/google/client.ts';

Deno.serve(handle(async (req) => {
  const user = await requireAllowedUser(req);
  const { data: conn } = await admin.from('google_connections')
    .select('google_email, scopes, connected_at').eq('user_id', user.id).maybeSingle();
  if (!conn) return { connected: false };

  const token = await getAccessToken(user.id);
  const probe = async (url: string) => {
    try { await gfetch(token, url); return 'ok'; } catch (e) { return explain((e as Error).message); }
  };
  const [gmail, calendar, drive] = await Promise.all([
    probe('https://gmail.googleapis.com/gmail/v1/users/me/profile'),
    // calendar.events scope can list events but not read calendar metadata
    probe('https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1'),
    probe('https://www.googleapis.com/drive/v3/about?fields=user'),
  ]);
  return { connected: true, email: conn.google_email, connected_at: conn.connected_at, gmail, calendar, drive };
}));

/** Turns Google's error text into a short, readable reason for the Settings screen. */
function explain(message: string): string {
  if (message.includes('has not been used in project') || message.includes('is disabled')) return 'api_disabled';
  if (message.includes('insufficient authentication scopes')) return 'missing_permission';
  if (message.includes('reconnect')) return 'reconnect';
  return 'error';
}
