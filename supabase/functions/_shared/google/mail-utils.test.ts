import { describe, expect, it } from 'vitest';
import {
  attachmentList,
  decodeEntities,
  fullText,
  safeEmailHtml,
  base64UrlDecode,
  base64UrlEncode,
  buildReplyRaw,
  followupCandidate,
  isAutomated,
  isReplyCandidate,
  messageText,
  parseAddress,
  parseAddressList,
  replySubject,
  stripQuotedAndSignature,
  theyReplied,
  type GmailMessage,
} from './mail-utils';

const ME = 'me@example.com';

function msg(from: string, extraHeaders: Record<string, string> = {}, labels: string[] = ['INBOX'], body = 'Hello'): GmailMessage {
  return {
    id: Math.random().toString(36).slice(2),
    threadId: 't1',
    labelIds: labels,
    payload: {
      mimeType: 'text/plain',
      headers: [{ name: 'From', value: from }, ...Object.entries(extraHeaders).map(([name, value]) => ({ name, value }))],
      body: { data: base64UrlEncode(body) },
    },
  };
}

describe('addresses and subjects', () => {
  it('parses display-name addresses', () => {
    expect(parseAddress('"Karim Rahman" <Karim@X.com>')).toEqual({ name: 'Karim Rahman', email: 'karim@x.com' });
    expect(parseAddress('sadia@y.com')).toEqual({ name: 'sadia@y.com', email: 'sadia@y.com' });
  });
  it('adds Re: once', () => {
    expect(replySubject('Deck')).toBe('Re: Deck');
    expect(replySubject('RE: Deck')).toBe('RE: Deck');
  });
});

describe('reply candidates', () => {
  it('a personal email from someone else needs a reply', () => {
    expect(isReplyCandidate([msg('Karim <karim@x.com>')], ME)).toBe(true);
  });
  it('not when I sent the last message', () => {
    expect(isReplyCandidate([msg('Karim <karim@x.com>'), msg(`Me <${ME}>`, {}, ['SENT'])], ME)).toBe(false);
  });
  it('filters newsletters, no-reply senders and promotions', () => {
    expect(isAutomated(msg('Shop <shop@x.com>', { 'List-Unsubscribe': '<mailto:u@x.com>' }))).toBe(true);
    expect(isAutomated(msg('noreply@bank.com'))).toBe(true);
    expect(isAutomated(msg('notifications@github.com'))).toBe(true);
    expect(isAutomated(msg('Deals <deals@x.com>', {}, ['INBOX', 'CATEGORY_PROMOTIONS']))).toBe(true);
    expect(isAutomated(msg('Server <ops@x.com>', { 'Auto-Submitted': 'auto-generated' }))).toBe(true);
    expect(isAutomated(msg('Sadia <sadia@y.com>'))).toBe(false);
  });
});

describe('bodies', () => {
  it('decodes UTF-8 including Bangla', () => {
    expect(base64UrlDecode(base64UrlEncode('শুভ জন্মদিন রাফি!'))).toBe('শুভ জন্মদিন রাফি!');
  });
  it('falls back to HTML when there is no plain part', () => {
    const m: GmailMessage = {
      id: '1', threadId: 't',
      payload: { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: base64UrlEncode('<p>Hi&nbsp;there</p><br>Bye') } }] },
    };
    expect(messageText(m)).toBe('Hi there\n\nBye');
  });
  it('strips quoted history and signatures', () => {
    const text = 'Sounds good, Tuesday works.\n\nThanks\n--\nKarim Rahman\nCEO\n\nOn Mon, 7 Dec 2026 at 10:00, Me <me@x.com> wrote:\n> old stuff';
    expect(stripQuotedAndSignature(text)).toBe('Sounds good, Tuesday works.\n\nThanks');
    expect(stripQuotedAndSignature('Yes!\n\nSent from my iPhone')).toBe('Yes!');
  });
});

describe('buildReplyRaw', () => {
  it('threads the reply and encodes a Bangla subject and body', () => {
    const raw = buildReplyRaw({
      from: ME, to: 'karim@x.com', subject: 'শুভেচ্ছা', body: 'ধন্যবাদ!\nSee you.',
      inReplyTo: '<abc@mail>', references: '<root@mail>',
    });
    const decoded = base64UrlDecode(raw);
    expect(decoded).toContain('To: karim@x.com');
    expect(decoded).toContain('In-Reply-To: <abc@mail>');
    expect(decoded).toContain('References: <root@mail> <abc@mail>');
    expect(decoded).toMatch(/Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=/);
    const bodyB64 = decoded.split('\r\n\r\n')[1];
    expect(new TextDecoder().decode(Uint8Array.from(atob(bodyB64), (c) => c.charCodeAt(0)))).toBe('ধন্যবাদ!\r\nSee you.');
  });
});

describe('follow-ups', () => {
  const NOW = Date.parse('2026-12-17T12:00:00Z');
  const sent = (to: string, daysAgo: number, subject = 'Proposal', extra: Record<string, string> = {}): GmailMessage => ({
    ...msg(ME, { To: to, Subject: subject, ...extra }, ['SENT']),
    internalDate: String(NOW - daysAgo * 86_400_000),
    snippet: 'Could you send the numbers by Friday?',
  });
  const got = (from: string, daysAgo: number): GmailMessage => ({ ...msg(from), internalDate: String(NOW - daysAgo * 86_400_000) });

  it('parses address lists with commas inside quotes', () => {
    expect(parseAddressList('"Rahman, Karim" <k@x.com>, s@y.com')).toEqual([
      { name: 'Rahman, Karim', email: 'k@x.com' },
      { name: 's@y.com', email: 's@y.com' },
    ]);
  });
  it('finds my unanswered email after 4 days', () => {
    const c = followupCandidate('t1', [got('Karim <k@x.com>', 9), sent('Karim <k@x.com>', 5)], ME, NOW);
    expect(c).toMatchObject({ threadId: 't1', toEmail: 'k@x.com', toName: 'Karim', subject: 'Proposal' });
  });
  it('waits until 4 days have passed', () => {
    expect(followupCandidate('t1', [sent('k@x.com', 3)], ME, NOW)).toBeNull();
  });
  it('skips threads where they wrote last', () => {
    const m = [sent('k@x.com', 6), got('k@x.com', 5)];
    expect(followupCandidate('t1', m, ME, NOW)).toBeNull();
    expect(theyReplied(m, ME)).toBe(true);
  });
  it('skips no-reply recipients, notes to myself and calendar replies', () => {
    expect(followupCandidate('t1', [sent('no-reply@shop.com', 5)], ME, NOW)).toBeNull();
    expect(followupCandidate('t1', [sent(ME, 5)], ME, NOW)).toBeNull();
    expect(followupCandidate('t1', [sent('k@x.com', 5, 'Accepted: Sync @ Thu')], ME, NOW)).toBeNull();
  });
});

describe('calendar mail', () => {
  it('is never a reply candidate', () => {
    const subjects = [
      'Invitation: Chalkpad sync @ Tue Dec 15, 2026 10:20pm',
      'Updated invitation: Chalkpad Azneef - Rumman @ Tue Dec 15',
      'Accepted: Weekly sync @ Thu',
      'Declined: Lunch',
      'Canceled event: Board call',
      'Updated invitation with note: Review',
    ];
    for (const s of subjects) expect(isReplyCandidate([msg('Azneef <a@x.com>', { Subject: s })], ME)).toBe(false);
  });
  it('catches Google Calendar as sender', () => {
    expect(isReplyCandidate([msg('Azneef <a@x.com>', { Subject: 'Sync', Sender: 'Google Calendar <calendar-notification@google.com>' })], ME)).toBe(false);
  });
  it('keeps normal mail about invitations', () => {
    expect(isReplyCandidate([msg('Azneef <a@x.com>', { Subject: 'Re: your invitation to speak' })], ME)).toBe(true);
  });
});

describe('safeEmailHtml', () => {
  it('removes active content and keeps the text', () => {
    const raw = '<html><head><meta http-equiv="refresh" content="0;url=x"><style>p{color:red}</style><script>alert(1)</script></head>'
      + '<body onload="x()"><p onclick=\'steal()\'>Hello <a href="javascript:alert(1)">there</a></p>'
      + '<img src="x" onerror="alert(1)"><form action="https://evil"><input name="pw"></form><iframe src="https://evil"></iframe>'
      + '<img src="cid:logo123"></body></html>';
    const { html, hiddenImages } = safeEmailHtml(raw);
    expect(html).not.toMatch(/script|onerror|onclick|onload|javascript:|<form|<input|<iframe|http-equiv/i);
    expect(html).toContain('Hello');
    expect(html).toContain('p{color:red}');
    expect(hiddenImages).toBe(1);
  });
});

describe('attachmentList and fullText', () => {
  const b64 = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_');
  const msg = {
    id: '1', threadId: 't',
    payload: { mimeType: 'multipart/mixed', parts: [
      { mimeType: 'text/plain', body: { data: b64('Can we meet Tuesday?\n\nOn Mon, X wrote:\n> old stuff') } },
      { mimeType: 'application/pdf', filename: 'invoice.pdf', body: { attachmentId: 'a1', size: 1200 } },
      { mimeType: 'image/png', filename: 'logo.png', headers: [{ name: 'Content-ID', value: '<logo>' }], body: { attachmentId: 'a2', size: 50 } },
    ] },
  };
  it('lists real attachments only', () => expect(attachmentList(msg)).toEqual([{ name: 'invoice.pdf', size: 1200 }]));
  it('keeps their words, drops the quoted history', () => expect(fullText(msg)).toBe('Can we meet Tuesday?'));
});

describe('decodeEntities', () => {
  it('turns Gmail snippet escapes back into characters', () => {
    expect(decodeEntities('I&#39;ll skip &quot;Friday&quot; &amp; call &#x2014; ok&hellip;')).toBe('I\'ll skip "Friday" & call — ok…');
    expect(decodeEntities('5 &lt; 6 &unknown;')).toBe('5 < 6 &unknown;');
  });
});
