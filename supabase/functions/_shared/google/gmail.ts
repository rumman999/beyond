// Gmail REST calls (Deno). Parsing/building lives in mail-utils.ts so it can be unit-tested.
import { gfetch } from './client.ts';
import {
  buildReplyRaw, clampTokens, header, isReplyCandidate, messageText, parseAddress, stripQuotedAndSignature,
  type GmailMessage,
} from './mail-utils.ts';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

type ThreadList = { threads?: { id: string }[] };
type Thread = { id: string; messages: GmailMessage[] };

/** Inbox threads from the last 7 days whose latest message is from someone else and looks personal. */
export async function listReplyCandidates(token: string, myEmail: string, max = 30) {
  const q = encodeURIComponent('in:inbox newer_than:7d -from:me -category:promotions -category:social -category:updates -category:forums');
  const list = await gfetch<ThreadList>(token, `${API}/threads?q=${q}&maxResults=${max}`);
  const meta = 'format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date'
    + '&metadataHeaders=List-Unsubscribe&metadataHeaders=List-Id&metadataHeaders=Auto-Submitted&metadataHeaders=Precedence';
  const threads = await Promise.all(
    (list.threads ?? []).map((t) => gfetch<Thread>(token, `${API}/threads/${t.id}?${meta}`)),
  );
  return threads
    .filter((t) => isReplyCandidate(t.messages, myEmail))
    .map((t) => {
      const last = t.messages[t.messages.length - 1];
      const from = parseAddress(header(last, 'From'));
      return {
        threadId: t.id,
        lastMessageId: last.id,
        fromName: from.name,
        fromEmail: from.email,
        subject: header(last, 'Subject') || '(no subject)',
        snippet: (last.snippet ?? '').slice(0, 300),
        receivedAt: new Date(Number(last.internalDate ?? Date.now())).toISOString(),
      };
    });
}

export type ThreadForReply = {
  threadId: string;
  subject: string;
  replyTo: string; // address the reply goes to
  inReplyTo: string; // Message-ID header of the latest message
  references: string;
  conversation: string; // cleaned text, oldest → newest, clamped to ~2k tokens
};

export async function getThreadForReply(token: string, threadId: string, myEmail: string): Promise<ThreadForReply> {
  const t = await gfetch<Thread>(token, `${API}/threads/${threadId}?format=full`);
  const last = [...t.messages].reverse().find((m) => parseAddress(header(m, 'From')).email !== myEmail.toLowerCase())
    ?? t.messages[t.messages.length - 1];
  const conversation = t.messages
    .slice(-6)
    .map((m) => {
      const from = parseAddress(header(m, 'From'));
      const who = from.email === myEmail.toLowerCase() ? 'ME' : `${from.name} <${from.email}>`;
      return `--- ${who} · ${header(m, 'Date')}\n${stripQuotedAndSignature(messageText(m))}`;
    })
    .join('\n\n');
  return {
    threadId,
    subject: header(t.messages[0], 'Subject') || '(no subject)',
    replyTo: header(last, 'Reply-To') || header(last, 'From'),
    inReplyTo: header(last, 'Message-ID') || header(last, 'Message-Id'),
    references: header(last, 'References'),
    conversation: clampTokens(conversation, 2000),
  };
}

/** Up to 2 of my recent emails to this person, to imitate my tone (≈300 tokens each). */
export async function myRecentEmailsTo(token: string, email: string): Promise<string[]> {
  const q = encodeURIComponent(`in:sent to:${email}`);
  const list = await gfetch<{ messages?: { id: string }[] }>(token, `${API}/messages?q=${q}&maxResults=2`);
  const msgs = await Promise.all((list.messages ?? []).map((m) => gfetch<GmailMessage>(token, `${API}/messages/${m.id}?format=full`)));
  return msgs.map((m) => clampTokens(stripQuotedAndSignature(messageText(m)), 300)).filter((s) => s.length > 20);
}

export async function sendReply(
  token: string,
  r: { from: string; to: string; subject: string; body: string; inReplyTo?: string; references?: string; threadId: string },
): Promise<{ id: string }> {
  const raw = buildReplyRaw(r);
  return await gfetch<{ id: string }>(token, `${API}/messages/send`, {
    method: 'POST',
    body: JSON.stringify({ raw, threadId: r.threadId }),
  });
}
