import { describe, expect, it } from 'vitest';
import {
  AIRestingError,
  callAI,
  extractJson,
  isAvailable,
  nextMidnight,
  type CallRecord,
  type Candidate,
  type RouterDeps,
} from './router';

const NOW = new Date('2026-12-17T10:00:00Z');

function cand(id: string, provider: Candidate['provider'], over: Partial<Candidate> = {}): Candidate {
  return {
    id, provider, model: id, max_tokens: 500, extra: {}, rpm: 10, rpd: 100, tpm: null, tpd: null,
    requests_today: 0, tokens_today: 0, requests_last_minute: 0, tokens_last_minute: 0,
    cooldown_until: null, reset_tz: 'UTC', ...over,
  };
}

function reply(content: string, status = 200, headers: Record<string, string> = {}) {
  const body = status === 200
    ? JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } })
    : content;
  return new Response(body, { status, headers });
}

/** Builds deps where each provider answers from a queue of canned responses. */
function deps(cands: Candidate[], answers: Record<string, () => Response>) {
  const records: CallRecord[] = [];
  const calls: string[] = [];
  const d: RouterDeps = {
    candidates: async () => cands,
    record: async (r) => { records.push(r); },
    apiKey: () => 'test-key',
    now: () => NOW,
    fetch: (async (_url: string, init: RequestInit) => {
      const model = JSON.parse(String(init.body)).model as string;
      calls.push(model);
      return answers[model]();
    }) as typeof fetch,
  };
  return { d, records, calls };
}

const parseDraft = (v: unknown) => {
  const o = v as { body?: unknown };
  if (typeof o.body !== 'string') throw new Error('body missing');
  return { body: o.body };
};
const REQ = { tier: 'quality' as const, task: 'test', system: 's', user: 'u', parse: parseDraft };

describe('callAI', () => {
  it('uses the first model when it works', async () => {
    const { d, calls } = deps([cand('a', 'gemini'), cand('b', 'groq')], {
      a: () => reply('{"body":"hi"}'),
      b: () => reply('{"body":"no"}'),
    });
    const r = await callAI(REQ, d);
    expect(r).toEqual({ data: { body: 'hi' }, modelId: 'a' });
    expect(calls).toEqual(['a']);
  });

  it('falls back on 429 and puts the failed model on cooldown', async () => {
    const { d, records, calls } = deps([cand('a', 'gemini'), cand('b', 'groq')], {
      a: () => reply('rate limited', 429, { 'retry-after': '30' }),
      b: () => reply('{"body":"from b"}'),
    });
    const r = await callAI(REQ, d);
    expect(r.modelId).toBe('b');
    expect(calls).toEqual(['a', 'b']);
    expect(records[0].ok).toBe(false);
    expect(records[0].cooldownUntil?.toISOString()).toBe('2026-12-17T10:00:30.000Z');
  });

  it('treats a daily-quota 429 as cooldown until the next reset', async () => {
    const { d, records } = deps([cand('a', 'gemini', { reset_tz: 'UTC' }), cand('b', 'groq')], {
      a: () => reply('{"error":{"status":"RESOURCE_EXHAUSTED","message":"requests per day"}}', 429),
      b: () => reply('{"body":"ok"}'),
    });
    await callAI(REQ, d);
    expect(records[0].cooldownUntil?.toISOString()).toBe('2026-12-18T00:00:00.000Z');
  });

  it('moves on when a model returns invalid output, without a cooldown', async () => {
    const { d, records } = deps([cand('a', 'gemini'), cand('b', 'groq')], {
      a: () => reply('Sure! Here is your email.'),
      b: () => reply('```json\n{"body":"clean"}\n```'),
    });
    const r = await callAI(REQ, d);
    expect(r.data.body).toBe('clean');
    expect(records[0].error).toMatch(/invalid_output/);
    expect(records[0].cooldownUntil).toBeNull();
  });

  it('skips models at 90% of their daily limit or cooling down', async () => {
    const { d, calls } = deps(
      [
        cand('a', 'gemini', { rpd: 20, requests_today: 18 }),
        cand('b', 'groq', { cooldown_until: '2026-12-17T10:05:00Z' }),
        cand('c', 'openrouter'),
      ],
      { a: () => reply('{}'), b: () => reply('{}'), c: () => reply('{"body":"c"}') },
    );
    const r = await callAI(REQ, d);
    expect(r.modelId).toBe('c');
    expect(calls).toEqual(['c']);
  });

  it('throws AIRestingError with the earliest time something frees up', async () => {
    const { d } = deps(
      [
        cand('a', 'gemini', { rpd: 20, requests_today: 20, reset_tz: 'UTC' }),
        cand('b', 'groq', { cooldown_until: '2026-12-17T10:05:00Z' }),
      ],
      {},
    );
    const err = await callAI(REQ, d).catch((e) => e);
    expect(err).toBeInstanceOf(AIRestingError);
    expect((err as AIRestingError).until?.toISOString()).toBe('2026-12-17T10:05:00.000Z');
  });

  it('sends the tier extras (e.g. reasoning_effort) and asks for JSON on Gemini/Groq only', async () => {
    const bodies: Record<string, unknown>[] = [];
    const d: RouterDeps = {
      candidates: async () => [cand('g', 'groq', { extra: { reasoning_effort: 'low' } }), cand('o', 'openrouter')],
      record: async () => {},
      apiKey: () => 'k',
      now: () => NOW,
      fetch: (async (_u: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return bodies.length === 1 ? reply('x', 500) : reply('{"body":"ok"}');
      }) as typeof fetch,
    };
    await callAI(REQ, d);
    expect(bodies[0].reasoning_effort).toBe('low');
    expect(bodies[0].response_format).toEqual({ type: 'json_object' });
    expect(bodies[1].response_format).toBeUndefined();
  });
});

describe('helpers', () => {
  it('extractJson handles fences and surrounding prose', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":2} hope it helps')).toEqual({ a: 2 });
    expect(() => extractJson('no json here')).toThrow();
  });

  it('nextMidnight works across timezones', () => {
    expect(nextMidnight('UTC', NOW).toISOString()).toBe('2026-12-18T00:00:00.000Z');
    // 10:00 UTC = 02:00 in Los Angeles (UTC-8) → next LA midnight is 08:00 UTC next day
    expect(nextMidnight('America/Los_Angeles', NOW).toISOString()).toBe('2026-12-18T08:00:00.000Z');
  });

  it('respects per-minute token limits', () => {
    const c = cand('g', 'groq', { tpm: 8000, tokens_last_minute: 7000, max_tokens: 2000 });
    expect(isAvailable(c, NOW, 500)).toBe(false);
    expect(isAvailable({ ...c, tokens_last_minute: 0 }, NOW, 500)).toBe(true);
  });
});
