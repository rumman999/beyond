// Pure email helpers (no imports): runs in Deno Edge Functions and in Node unit tests.

export type Header = { name: string; value: string };

export type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: Header[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
};

export type GmailMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
};

export function header(msg: GmailMessage | GmailPart, name: string): string {
  const headers = 'payload' in msg ? msg.payload?.headers : (msg as GmailPart).headers;
  return headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
}

/** "Karim Rahman <karim@x.com>" → { name: "Karim Rahman", email: "karim@x.com" } */
export function parseAddress(raw: string): { name: string; email: string } {
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || m[2].trim(), email: m[2].trim().toLowerCase() };
  const email = raw.trim().toLowerCase();
  return { name: email, email };
}

// ---- base64url (Gmail bodies and raw messages) ----

export function base64UrlDecode(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function base64UrlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(data: string): Uint8Array {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function base64Encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

// ---- reading bodies ----

function findPart(part: GmailPart | undefined, mime: string): GmailPart | undefined {
  if (!part) return undefined;
  if (part.mimeType === mime && part.body?.data) return part;
  for (const p of part.parts ?? []) {
    const hit = findPart(p, mime);
    if (hit) return hit;
  }
  return undefined;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Plain-text body of a message (prefers text/plain, falls back to HTML converted to text). */
export function messageText(msg: GmailMessage): string {
  const plain = findPart(msg.payload, 'text/plain');
  if (plain?.body?.data) return base64UrlDecode(plain.body.data);
  const html = findPart(msg.payload, 'text/html');
  if (html?.body?.data) return htmlToText(base64UrlDecode(html.body.data));
  if (msg.payload?.body?.data) return base64UrlDecode(msg.payload.body.data);
  return msg.snippet ?? '';
}

/** PDF attachments of a message (filename + Gmail attachment id + size). */
export function pdfAttachments(msg: GmailMessage): { filename: string; attachmentId: string; size: number }[] {
  const out: { filename: string; attachmentId: string; size: number }[] = [];
  const walk = (p?: GmailPart) => {
    if (!p) return;
    const isPdf = p.mimeType === 'application/pdf' || /\.pdf$/i.test(p.filename ?? '');
    if (isPdf && p.body?.attachmentId) out.push({ filename: p.filename || 'receipt.pdf', attachmentId: p.body.attachmentId, size: p.body.size ?? 0 });
    for (const c of p.parts ?? []) walk(c);
  };
  walk(msg.payload);
  return out;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The email as a self-contained HTML page (scripts removed), for saving to Drive as a Google Doc. */
export function messageHtml(msg: GmailMessage): string {
  const html = findPart(msg.payload, 'text/html');
  const body = html?.body?.data
    ? base64UrlDecode(html.body.data).replace(/<(script|iframe|object|embed)[\s\S]*?<\/\1>/gi, '').replace(/\son\w+="[^"]*"/gi, '')
    : `<pre style="white-space:pre-wrap;font-family:sans-serif">${escapeHtml(messageText(msg))}</pre>`;
  const meta = ['From', 'Date', 'Subject'].map((h) => `<b>${h}:</b> ${escapeHtml(header(msg, h))}`).join('<br>');
  return `<html><head><meta charset="utf-8"></head><body><p style="color:#555">${meta}</p><hr>${body}</body></html>`;
}

/** Text of the HTML part only (some receipts put the prices only there). */
export function htmlPartText(msg: GmailMessage): string {
  const html = findPart(msg.payload, 'text/html');
  return html?.body?.data ? htmlToText(base64UrlDecode(html.body.data)) : '';
}

/** Removes quoted history ("On … wrote:", "> lines") and common signatures. */
export function stripQuotedAndSignature(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^On .{5,200}wrote:\s*$/i.test(t)) break; // Gmail/Apple quote header
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(t)) break;
    if (/^From:\s.+/i.test(t) && out.length > 0 && /^\s*$/.test(out[out.length - 1] ?? '')) break; // Outlook
    if (/^(--|__)\s*$/.test(t)) break; // signature delimiter
    if (/^Sent from my (iPhone|iPad|Android|Galaxy|mobile)/i.test(t)) break;
    if (t.startsWith('>')) continue;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Trims text to roughly `maxTokens` (≈4 chars/token), keeping the end where the latest message is. */
export function clampTokens(text: string, maxTokens: number): string {
  const max = maxTokens * 4;
  return text.length <= max ? text : '…' + text.slice(text.length - max);
}

// ---- deciding what needs a reply (rules first, so the AI is only asked about real candidates) ----

const NO_REPLY = /(^|[._-])(no-?reply|do-?not-?reply|notifications?|mailer-daemon|bounce|alerts?|news(letter)?)([._@-]|$)/i;

// Calendar mail: invitations, updates, answers and cancellations (Google Calendar, Outlook, Calendly…).
export const CALENDAR_SUBJECT =
  /^(invitation|updated invitation|invitation updated|new event|accepted|declined|tentative|tentatively accepted|canceled event|cancelled event|event canceled|event cancelled|canceled|cancelled)( with note)?\s*:/i;

export function isCalendarMail(msg: GmailMessage): boolean {
  if (CALENDAR_SUBJECT.test(header(msg, 'Subject').trim())) return true;
  const sender = parseAddress(header(msg, 'Sender') || header(msg, 'From')).email;
  return sender === 'calendar-notification@google.com' || sender.endsWith('@calendar.google.com');
}

export function isAutomated(msg: GmailMessage): boolean {
  if (isCalendarMail(msg)) return true; // the calendar handles these; no email reply needed
  const from = parseAddress(header(msg, 'From')).email;
  if (NO_REPLY.test(from.split('@')[0])) return true;
  if (header(msg, 'List-Unsubscribe') || header(msg, 'List-Id')) return true;
  const auto = header(msg, 'Auto-Submitted').toLowerCase();
  if (auto && auto !== 'no') return true;
  if (/bulk|list|junk/i.test(header(msg, 'Precedence'))) return true;
  const labels = msg.labelIds ?? [];
  if (labels.some((l) => ['CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS', 'SPAM'].includes(l))) {
    return true;
  }
  return false;
}

/** A thread is a reply candidate when its latest message is from someone else and looks personal. */
export function isReplyCandidate(messages: GmailMessage[], myEmail: string): boolean {
  const last = messages[messages.length - 1];
  if (!last) return false;
  const from = parseAddress(header(last, 'From')).email;
  if (from === myEmail.toLowerCase()) return false;
  if ((last.labelIds ?? []).includes('SENT')) return false;
  return !isAutomated(last);
}

// ---- building a reply ----

function encodeHeader(value: string): string {
  // RFC 2047 encoded-word for non-ASCII (e.g. Bangla subjects)
  return /^[\x20-\x7E]*$/.test(value) ? value : `=?UTF-8?B?${base64Encode(value)}?=`;
}

export function replySubject(subject: string): string {
  return /^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`;
}

export type ReplyInput = {
  from: string; // the signed-in user's address
  to: string;
  cc?: string;
  subject: string;
  body: string;
  inReplyTo?: string; // Message-ID of the message being answered
  references?: string; // existing References header
};

/** RFC 2822 reply, base64url-encoded for Gmail's messages.send `raw` field. */
export function buildReplyRaw(r: ReplyInput): string {
  const refs = [r.references, r.inReplyTo].filter(Boolean).join(' ').trim();
  const lines = [
    `From: ${r.from}`,
    `To: ${r.to}`,
    ...(r.cc ? [`Cc: ${r.cc}`] : []),
    `Subject: ${encodeHeader(replySubject(r.subject))}`,
    ...(r.inReplyTo ? [`In-Reply-To: ${r.inReplyTo}`] : []),
    ...(refs ? [`References: ${refs}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64Encode(r.body.replace(/\r?\n/g, '\r\n')),
  ];
  return base64UrlEncode(lines.join('\r\n'));
}

// ---- follow-ups: my sent emails still waiting for an answer ----

/** "A <a@x.com>, \"B, Jr\" <b@y.com>, c@z.com" → three addresses (commas inside quotes are kept). */
export function parseAddressList(raw: string): { name: string; email: string }[] {
  const parts: string[] = [];
  let cur = '';
  let quoted = false;
  let angle = false;
  for (const ch of raw) {
    if (ch === '"') quoted = !quoted;
    if (ch === '<') angle = true;
    if (ch === '>') angle = false;
    if (ch === ',' && !quoted && !angle) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter((p) => p.includes('@')).map(parseAddress);
}

// Calendar replies, out-of-office answers and similar mails I "sent" without writing them.
const NOT_A_REAL_SEND = /^(automatic reply|out of office|auto[- ]?reply)\b/i;

export type FollowupCandidate = {
  threadId: string;
  lastMessageId: string;
  toName: string;
  toEmail: string;
  subject: string;
  snippet: string;
  sentAt: string;
};

/**
 * A thread needs a follow-up when my message is the latest one, it went to a real person
 * (not me, not a no-reply address), it is not an automatic mail, and it is at least `days` old.
 */
export function followupCandidate(
  threadId: string, messages: GmailMessage[], myEmail: string, now: number, days = 4,
): FollowupCandidate | null {
  const last = messages[messages.length - 1];
  if (!last) return null;
  const me = myEmail.toLowerCase();
  const from = parseAddress(header(last, 'From')).email;
  if (from !== me && !(last.labelIds ?? []).includes('SENT')) return null; // they wrote last
  if ((last.labelIds ?? []).includes('DRAFT')) return null;
  const sentAt = Number(last.internalDate ?? 0);
  if (!sentAt || now - sentAt < days * 86_400_000) return null;
  const subject = header(last, 'Subject') || header(messages[0], 'Subject') || '(no subject)';
  if (NOT_A_REAL_SEND.test(subject.trim()) || CALENDAR_SUBJECT.test(subject.trim())) return null;
  const to = parseAddressList(header(last, 'To'))
    .filter((a) => a.email !== me && !NO_REPLY.test(a.email.split('@')[0]));
  if (!to.length) return null;
  return {
    threadId,
    lastMessageId: last.id,
    toName: to[0].name,
    toEmail: to[0].email,
    subject,
    snippet: (last.snippet ?? '').slice(0, 300),
    sentAt: new Date(sentAt).toISOString(),
  };
}

/** True when someone else wrote the latest message (the follow-up got its answer). */
export function theyReplied(messages: GmailMessage[], myEmail: string): boolean {
  const last = messages[messages.length - 1];
  if (!last) return false;
  return parseAddress(header(last, 'From')).email !== myEmail.toLowerCase() && !(last.labelIds ?? []).includes('SENT');
}

// ---- reading an email in the app (Approve cards, draft review) ----

/** Their words, as written: quoted history and signature trimmed, capped at 20k characters. */
export function fullText(msg: GmailMessage): string {
  const raw = messageText(msg).replace(/\r\n/g, '\n');
  const clean = stripQuotedAndSignature(raw).trim();
  return (clean || raw.trim()).slice(0, 20_000);
}

/** Named attachments (not inline pictures), for a list he can see. */
export function attachmentList(msg: GmailMessage): { name: string; size: number }[] {
  const out: { name: string; size: number }[] = [];
  const walk = (p?: GmailPart) => {
    if (!p) return;
    const inline = !!header(p, 'Content-ID') || /^inline/i.test(header(p, 'Content-Disposition'));
    if (p.filename && p.body?.attachmentId && !(inline && p.mimeType?.startsWith('image/'))) {
      out.push({ name: p.filename, size: p.body.size ?? 0 });
    }
    for (const c of p.parts ?? []) walk(c);
  };
  walk(msg.payload);
  return out;
}

/**
 * The email's HTML made inert for showing in a sandboxed iframe (the sandbox and a strict CSP are the main
 * protection; this removes active parts as a second layer). Pictures pasted into the email (cid:) can't be
 * shown without downloading them, so they become a small note.
 */
export function safeEmailHtml(raw: string): { html: string; hiddenImages: number } {
  let hiddenImages = 0;
  const styles = [...raw.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  const bodyMatch = raw.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  let html = bodyMatch ? bodyMatch[1] : raw.replace(/<head[\s\S]*?<\/head>/i, '');
  html = html
    .replace(/<(script|iframe|object|embed|frameset|frame|applet|svg|math|template|noscript|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(script|iframe|object|embed|frameset|frame|applet|form|input|button|select|textarea|link|meta|base|html|head|body)\b[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(href|src|action|formaction|background|xlink:href)\s*=\s*("|')\s*(javascript|vbscript|data:text\/html)[\s\S]*?\2/gi, ' $1="#"')
    .replace(/<img\b[^>]*\bsrc\s*=\s*("|')cid:[^"']*\1[^>]*>/gi, () => {
      hiddenImages++;
      return '<span style="display:inline-block;padding:2px 6px;border:1px dashed #bbb;border-radius:4px;color:#888;font-size:12px">picture</span>';
    });
  const css = styles.replace(/@import[^;]*;/gi, '').replace(/expression\s*\(/gi, '(');
  return { html: (css ? `<style>${css}</style>` : '') + html, hiddenImages };
}

/** Gmail snippets come HTML-escaped ("I&#39;ll"): turn entities back into characters. */
export function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', mdash: '—', ndash: '–' };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return named[e.toLowerCase()] ?? m;
  });
}
