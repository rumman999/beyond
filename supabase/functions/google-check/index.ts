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
    try { await gfetch(token, url); return 'ok'; } catch (e) { return (e as Error).message.slice(0, 120); }
  };
  const [gmail, calendar, drive] = await Promise.all([
    probe('https://gmail.googleapis.com/gmail/v1/users/me/profile'),
    probe('https://www.googleapis.com/calendar/v3/calendars/primary'),
    probe('https://www.googleapis.com/drive/v3/about?fields=user'),
  ]);
  return { connected: true, email: conn.google_email, connected_at: conn.connected_at, gmail, calendar, drive };
}));
