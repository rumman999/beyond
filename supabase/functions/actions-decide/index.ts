// The ONLY place that sends or changes anything. Runs when the user taps Approve (optionally with edits) or Skip.
import { admin, HttpError, requireAllowedUser } from '../_shared/admin.ts';
import { getAccessToken } from '../_shared/google/client.ts';
import { sendReply } from '../_shared/google/gmail.ts';
import { insertEvent, moveEvent } from '../_shared/google/calendar.ts';
import type { CreatePayload, MovePayload } from '../_shared/command.ts';
import { handle } from '../_shared/handler.ts';

type EmailPayload = {
  threadId: string; to: string; cc?: string; subject: string; body: string; inReplyTo?: string; references?: string;
};

Deno.serve(handle(async (req) => {
  const user = await requireAllowedUser(req);
  const { action_id, decision, edits } = await req.json().catch(() => ({}));
  if (!['approve', 'skip'].includes(decision)) throw new HttpError(400, 'decision must be approve or skip');

  const { data: action } = await admin.from('actions').select('*').eq('id', action_id).eq('user_id', user.id).maybeSingle();
  if (!action) throw new HttpError(404, 'Action not found');
  if (action.status !== 'pending') throw new HttpError(409, `Already ${action.status}`);
  const now = new Date().toISOString();

  if (decision === 'skip') {
    await admin.from('actions').update({ status: 'skipped', decided_at: now }).eq('id', action.id);
    if (action.thread_id) {
      // A skipped nudge is not offered again for that message; a skipped reply drops off "Needs a reply".
      const table = action.type === 'email_nudge' ? 'followups' : 'email_triage';
      await admin.from(table).update({ status: 'dismissed', updated_at: now }).eq('thread_id', action.thread_id);
    }
    return { status: 'skipped' };
  }

  if (action.type === 'event_create' || action.type === 'event_move') return await approveEvent(action, user.id, now);
  if (action.type !== 'email_reply' && action.type !== 'email_nudge') {
    throw new HttpError(400, `Approving ${action.type} is not supported yet`);
  }

  const payload = { ...(action.payload as EmailPayload) };
  let edited = false;
  if (edits && typeof edits.body === 'string' && edits.body.trim() && edits.body !== payload.body) {
    payload.body = edits.body.slice(0, 20000);
    edited = true;
  }
  if (edits && typeof edits.subject === 'string' && edits.subject.trim() && edits.subject !== payload.subject) {
    payload.subject = edits.subject.slice(0, 300);
    edited = true;
  }

  // Claim the action first so a double tap can't send twice.
  const { data: claimed } = await admin.from('actions').update({ status: 'sent', decided_at: now, payload, edited })
    .eq('id', action.id).eq('status', 'pending').select('id');
  if (!claimed?.length) throw new HttpError(409, 'Already decided');

  try {
    const token = await getAccessToken(user.id);
    const sent = await sendReply(token, { from: user.email!, ...payload });
    if (action.thread_id && action.type === 'email_nudge') {
      // The nudge is now the latest message: remembering its id means the thread is nudged only once.
      await admin.from('followups').update({ status: 'nudged', last_message_id: sent.id, updated_at: now }).eq('thread_id', action.thread_id);
    } else if (action.thread_id) {
      await admin.from('email_triage').update({ status: 'done', updated_at: now }).eq('thread_id', action.thread_id);
    }
    return { status: 'sent', message_id: sent.id };
  } catch (e) {
    await admin.from('actions').update({ status: 'failed', error: (e as Error).message.slice(0, 500) }).eq('id', action.id);
    throw e;
  }
}));

type ActionRow = { id: string; type: string; payload: unknown };

/** Adds or moves a calendar event. Claimed first, like emails, so a double tap can't apply it twice. */
async function approveEvent(action: ActionRow, userId: string, now: string) {
  const { data: claimed } = await admin.from('actions').update({ status: 'sent', decided_at: now })
    .eq('id', action.id).eq('status', 'pending').select('id');
  if (!claimed?.length) throw new HttpError(409, 'Already decided');
  try {
    const token = await getAccessToken(userId);
    if (action.type === 'event_create') {
      const p = action.payload as CreatePayload;
      const ev = await insertEvent(token, {
        summary: p.summary, times: { start: p.start, end: p.end, allDay: p.allDay }, tz: p.tz,
        location: p.location, attendees: p.attendees,
      });
      return { status: 'sent', event_link: ev.htmlLink ?? null };
    }
    const p = action.payload as MovePayload;
    const ev = await moveEvent(token, p.eventId, { start: p.start, end: p.end, allDay: p.allDay }, p.tz, p.guests > 0);
    return { status: 'sent', event_link: ev.htmlLink ?? null };
  } catch (e) {
    await admin.from('actions').update({ status: 'failed', error: (e as Error).message.slice(0, 500) }).eq('id', action.id);
    throw e;
  }
}
