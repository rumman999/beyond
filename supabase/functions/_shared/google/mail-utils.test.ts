import { describe, expect, it } from 'vitest';
import {
  base64UrlDecode,
  base64UrlEncode,
  buildReplyRaw,
  isAutomated,
  isReplyCandidate,
  messageText,
  parseAddress,
  replySubject,
  stripQuotedAndSignature,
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
