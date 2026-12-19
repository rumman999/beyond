// Gmail REST calls (Deno). Parsing/building lives in mail-utils.ts so it can be unit-tested.
import { gfetch } from './client.ts';
import {
  attachmentList, decodeEntities, fullText, safeEmailHtml,
  base64UrlToBytes, buildReplyRaw, clampTokens, followupCandidate, header, isReplyCandidate, messageText, parseAddress, parseAddressList,
  stripQuotedAndSignature, theyReplied, type FollowupCandidate, type GmailMessage,
} from './mail-utils.ts';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

type ThreadList = { threads?: { id: string }[] };
type Thread = { id: string; messages: GmailMessage[] };

/** Inbox threads from the last 7 days whose latest message is from someone else and looks personal. */
export async function listReplyCandidates(token: string, myEmail: string, max = 30) {
  const q = encodeURIComponent('in:inbox newer_than:7d -from:me -category:promotions -category:social -category:updates -category:forums');
  const list = await gfetch<ThreadList>(token, `${API}/threads?q=${q}&maxResults=${max}`);
  const meta = 'format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Sender'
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
        snippet: decodeEntities(last.snippet ?? '').slice(0, 300),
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
  r: { from: string; to: string; cc?: string; subject: string; body: string; inReplyTo?: string; references?: string; threadId: string },
): Promise<{ id: string }> {
  const raw = buildReplyRaw(r);
  return await gfetch<{ id: string }>(token, `${API}/messages/send`, {
    method: 'POST',
    body: JSON.stringify({ raw, threadId: r.threadId }),
  });
}

// ---- follow-ups ----

/**
 * Sent threads from the last 15 days, sorted into: waiting for an answer (4+ days old)
 * and answered (someone else wrote last). One list call + one metadata call per thread.
 */
export async function listSentThreads(token: string, myEmail: string, now = Date.now(), days = 4) {
  const q = encodeURIComponent(`in:sent older_than:${days}d newer_than:15d`);
  const list = await gfetch<ThreadList>(token, `${API}/threads?q=${q}&maxResults=40`);
  const meta = 'format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject';
  const threads = await Promise.all(
    (list.threads ?? []).map((t) => gfetch<Thread>(token, `${API}/threads/${t.id}?${meta}`)),
  );
  const waiting: FollowupCandidate[] = [];
  const replied: string[] = [];
  for (const t of threads) {
    if (theyReplied(t.messages, myEmail)) replied.push(t.id);
    else {
      const c = followupCandidate(t.id, t.messages, myEmail, now, days);
      if (c) waiting.push(c);
    }
  }
  return { waiting, replied, seen: threads.map((t) => t.id) };
}

/** A gentle nudge goes to the people my last message went to, threaded under it. */
export async function getThreadForNudge(token: string, threadId: string, myEmail: string) {
  const t = await gfetch<Thread>(token, `${API}/threads/${threadId}?format=full`);
  const mine = [...t.messages].reverse().find((m) => parseAddress(header(m, 'From')).email === myEmail.toLowerCase())
    ?? t.messages[t.messages.length - 1];
  const me = myEmail.toLowerCase();
  const to = parseAddressList(header(mine, 'To')).filter((a) => a.email !== me);
  const cc = parseAddressList(header(mine, 'Cc')).filter((a) => a.email !== me);
  const conversation = t.messages
    .slice(-4)
    .map((m) => {
      const from = parseAddress(header(m, 'From'));
      const who = from.email === me ? 'ME' : `${from.name} <${from.email}>`;
      return `--- ${who} · ${header(m, 'Date')}\n${stripQuotedAndSignature(messageText(m))}`;
    })
    .join('\n\n');
  return {
    threadId,
    subject: header(t.messages[0], 'Subject') || '(no subject)',
    to: formatList(to),
    cc: formatList(cc),
    toName: to[0]?.name ?? to[0]?.email ?? '',
    inReplyTo: header(mine, 'Message-ID') || header(mine, 'Message-Id'),
    references: header(mine, 'References'),
    conversation: clampTokens(conversation, 1500),
  };
}

function formatList(list: { name: string; email: string }[]): string {
  return list
    .map((a) => (a.name && a.name !== a.email ? `"${a.name.replace(/["\\\r\n]/g, '')}" <${a.email}>` : a.email))
    .join(', ');
}

// ---- meeting prep ----

export type LastContact = { last_at: string; last_subject: string; last_dir: 'from' | 'to'; snippets: string[] } | null;

/** The latest emails with one person (either direction), for "last contact" on a prep note. Rules only. */
export async function lastContact(token: string, email: string, myEmail: string): Promise<LastContact> {
  const q = encodeURIComponent(`from:${email} OR to:${email}`);
  const list = await gfetch<{ messages?: { id: string }[] }>(token, `${API}/messages?q=${q}&maxResults=2`);
  if (!list.messages?.length) return null;
  const meta = 'format=metadata&metadataHeaders=From&metadataHeaders=Subject';
  const msgs = await Promise.all(list.messages.map((m) => gfetch<GmailMessage>(token, `${API}/messages/${m.id}?${meta}`)));
  const latest = msgs[0];
  return {
    last_at: new Date(Number(latest.internalDate ?? Date.now())).toISOString(),
    last_subject: header(latest, 'Subject') || '(no subject)',
    last_dir: parseAddress(header(latest, 'From')).email === myEmail.toLowerCase() ? 'to' : 'from',
    snippets: msgs.map((m) => `${header(m, 'Subject')}: ${(m.snippet ?? '').slice(0, 200)}`),
  };
}

// ---- receipts ----

/** Message ids that may be receipts, newest first. */
export async function listReceiptIds(token: string, days: number, max = 100): Promise<string[]> {
  const q = encodeURIComponent(
    `(category:purchases OR subject:(receipt OR invoice OR "order confirmation" OR "payment confirmation" OR "payment received" `
    + `OR "your order" OR bill OR subscription OR renewal OR "your payment" OR transaction)) newer_than:${days}d -in:spam -in:trash -in:drafts -in:sent`,
  );
  const ids: string[] = [];
  let page: string | undefined;
  do {
    const r = await gfetch<{ messages?: { id: string }[]; nextPageToken?: string }>(
      token, `${API}/messages?q=${q}&maxResults=100${page ? `&pageToken=${page}` : ''}`,
    );
    ids.push(...(r.messages ?? []).map((m) => m.id));
    page = r.nextPageToken;
  } while (page && ids.length < max);
  return ids.slice(0, max);
}

export async function getMessage(token: string, id: string): Promise<GmailMessage> {
  return gfetch<GmailMessage>(token, `${API}/messages/${id}?format=full`);
}

export async function getAttachment(token: string, messageId: string, attachmentId: string): Promise<Uint8Array> {
  const r = await gfetch<{ data: string }>(token, `${API}/messages/${messageId}/attachments/${attachmentId}`);
  return base64UrlToBytes(r.data);
}

/** Subjects of emails he sent in the last N days (Re:/Fwd: removed, no duplicates): themes of his week. */
export async function listSentSubjects(token: string, days = 7, max = 20): Promise<string[]> {
  const q = encodeURIComponent(`in:sent newer_than:${days}d`);
  const list = await gfetch<{ messages?: { id: string }[] }>(token, `${API}/messages?q=${q}&maxResults=${max}`);
  const msgs = await Promise.all(
    (list.messages ?? []).map((m) => gfetch<GmailMessage>(token, `${API}/messages/${m.id}?format=metadata&metadataHeaders=Subject`)),
  );
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of msgs) {
    const s = header(m, 'Subject').replace(/^\s*((re|fwd?|fw)\s*:\s*)+/i, '').trim().slice(0, 100);
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  }
  return out;
}

export type ViewMessage = {
  from_name: string; from_email: string; mine: boolean; date: string;
  text: string; html: string | null; hidden_images: number; attachments: { name: string; size: number }[];
};

/** The last 3 messages of a thread for reading in the app: exact words, safe HTML, attachment names. */
export async function getThreadForView(token: string, threadId: string, myEmail: string) {
  const t = await gfetch<Thread>(token, `${API}/threads/${threadId}?format=full`);
  const me = myEmail.toLowerCase();
  const messages: ViewMessage[] = t.messages.slice(-3).map((m) => {
    const from = parseAddress(header(m, 'From'));
    const rawHtml = findHtml(m);
    const safe = rawHtml ? safeEmailHtml(rawHtml) : null;
    return {
      from_name: from.name, from_email: from.email, mine: from.email === me,
      date: new Date(Number(m.internalDate ?? Date.now())).toISOString(),
      text: fullText(m),
      html: safe ? safe.html.slice(0, 300_000) : null,
      hidden_images: safe?.hiddenImages ?? 0,
      attachments: attachmentList(m),
    };
  });
  return {
    thread_id: threadId,
    subject: header(t.messages[0], 'Subject') || '(no subject)',
    total: t.messages.length,
    gmail_url: `https://mail.google.com/mail/u/0/#all/${threadId}`,
    messages,
  };
}

function findHtml(m: GmailMessage): string | null {
  const walk = (p?: GmailMessage['payload']): string | null => {
    if (!p) return null;
    if (p.mimeType === 'text/html' && p.body?.data) return new TextDecoder().decode(base64UrlToBytes(p.body.data));
    for (const c of p.parts ?? []) {
      const hit = walk(c);
      if (hit) return hit;
    }
    return null;
  };
  return walk(m.payload);
}
