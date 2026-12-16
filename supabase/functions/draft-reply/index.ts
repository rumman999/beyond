// Draft a reply on tap, or redraft an existing one with a requested change ("make it shorter").
import { admin, HttpError, requireAllowedUser } from '../_shared/admin.ts';
import { draftReply } from '../_shared/drafts.ts';
import { getAccessToken } from '../_shared/google/client.ts';
import { handle } from '../_shared/handler.ts';
import { displayName } from '../_shared/user.ts';

Deno.serve(handle(async (req) => {
  const user = await requireAllowedUser(req);
  const { thread_id, action_id, instruction } = await req.json().catch(() => ({}));

  let threadId = thread_id as string | undefined;
  let previousBody: string | undefined;
  if (action_id) {
    const { data: action } = await admin.from('actions').select('thread_id, payload, status')
      .eq('id', action_id).eq('user_id', user.id).maybeSingle();
    if (!action || action.status !== 'pending') throw new HttpError(404, 'Draft not found or already decided');
    threadId = action.thread_id;
    previousBody = (action.payload as { body?: string }).body;
  }
  if (!threadId) throw new HttpError(400, 'thread_id or action_id is required');

  const token = await getAccessToken(user.id);
  return await draftReply({
    userId: user.id, myEmail: user.email!, myName: displayName(user), token, threadId,
    origin: 'tap',
    instruction: typeof instruction === 'string' && instruction.trim() ? instruction.trim().slice(0, 300) : undefined,
    previousBody,
    existingActionId: action_id,
  });
}));
