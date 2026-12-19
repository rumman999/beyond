// Read-only: one email thread for reading in the app before he replies (Approve cards, draft review).
// No AI, nothing is sent or changed. Only threads Beyond already knows about can be opened.
import { admin, HttpError, requireAllowedUser } from '../_shared/admin.ts';
import { getAccessToken } from '../_shared/google/client.ts';
import { getThreadForView } from '../_shared/google/gmail.ts';
import { handle } from '../_shared/handler.ts';

Deno.serve(handle(async (req) => {
  const user = await requireAllowedUser(req);
  const { thread_id } = await req.json().catch(() => ({}));
  if (typeof thread_id !== 'string' || !/^[0-9a-f]{8,32}$/i.test(thread_id)) throw new HttpError(400, 'thread_id is required');

  const [a, t, f] = await Promise.all([
    admin.from('actions').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('thread_id', thread_id),
    admin.from('email_triage').select('thread_id', { count: 'exact', head: true }).eq('user_id', user.id).eq('thread_id', thread_id),
    admin.from('followups').select('thread_id', { count: 'exact', head: true }).eq('user_id', user.id).eq('thread_id', thread_id),
  ]);
  if (!a.count && !t.count && !f.count) throw new HttpError(404, 'Beyond doesn’t know this email');

  const token = await getAccessToken(user.id);
  return await getThreadForView(token, thread_id, user.email!);
}));
