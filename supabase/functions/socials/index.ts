// Socials: weekly content ideas (Sunday 08:00 timer, or "New ideas") and comment-reply drafts.
// Nothing is ever posted: he copies what he wants.
import { allowedUser, HttpError, isCronRequest, requireAllowedUser } from '../_shared/admin.ts';
import { getAccessToken } from '../_shared/google/client.ts';
import { handle } from '../_shared/handler.ts';
import { draftCommentReplies, makeIdeas } from '../_shared/socials.ts';
import { withTap } from '../_shared/taps.ts';

Deno.serve(handle(async (req) => {
  const fromCron = isCronRequest(req);
  const user = fromCron ? await allowedUser(req) : await requireAllowedUser(req);
  if (!user) return { skipped: 'no connected user' };
  const body = await req.json().catch(() => ({}));

  if (body.op === 'ideas') {
    const token = await getAccessToken(user.id);
    return fromCron ? await makeIdeas(user, token, true) : await withTap(user.id, 'ideas', () => makeIdeas(user, token, false));
  }
  if (body.op === 'reply' && !fromCron) {
    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
    if (!comment) throw new HttpError(400, 'Paste the comment first');
    if (comment.length > 2000) throw new HttpError(400, 'That comment is too long (max 2,000 characters)');
    const post = typeof body.post === 'string' ? body.post.trim().slice(0, 2000) : undefined;
    return await withTap(user.id, 'comment_reply', () => draftCommentReplies(user.id, {
      comment, post, tone: typeof body.tone === 'string' ? body.tone : undefined,
      platform: typeof body.platform === 'string' ? body.platform : undefined,
    }));
  }
  throw new HttpError(400, 'op must be ideas or reply');
}));
