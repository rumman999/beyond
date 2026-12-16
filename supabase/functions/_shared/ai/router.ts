// Multi-provider AI router (Gemini → Groq → OpenRouter) built around free-tier limits.
// Runtime-agnostic on purpose: no imports, so it runs in Supabase Edge Functions (Deno)
// and in Node unit tests. The database and HTTP are passed in.

export type Tier = 'quality' | 'light';
export type Provider = 'gemini' | 'groq' | 'openrouter';

export type Candidate = {
  id: string;
  provider: Provider;
  model: string;
  max_tokens: number;
  extra: Record<string, unknown>;
  rpm: number;
  rpd: number;
  tpm: number | null;
  tpd: number | null;
  requests_today: number;
  tokens_today: number;
  requests_last_minute: number;
  tokens_last_minute: number;
  cooldown_until: string | null;
  reset_tz: string;
};

export type CallRecord = {
  modelId: string;
  task: string;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  error: string | null;
  cooldownUntil: Date | null;
};

export type RouterDeps = {
  candidates: (tier: Tier) => Promise<Candidate[]>;
  record: (r: CallRecord) => Promise<void>;
  apiKey: (provider: Provider) => string | undefined;
  fetch: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
};

export type AIRequest<T> = {
  tier: Tier;
  task: string; // short label for the call log, e.g. 'draft_reply'
  system: string;
  user: string;
  /** Validates the parsed JSON; throw to reject (the router then tries the next model). */
  parse: (value: unknown) => T;
  temperature?: number;
};

export type AIResult<T> = { data: T; modelId: string };

/** Thrown when every model is out of quota or cooling down. */
export class AIRestingError extends Error {
  constructor(public until: Date | null) {
    super('ai_resting');
  }
}

export const BASE_URLS: Record<Provider, string> = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
};

const HEADROOM = 0.9; // stop at 90% of a daily limit so a burst can't hit the wall
const SHORT_COOLDOWN_MS = 60_000;

/** Rough token estimate (≈4 characters per token) used to respect per-minute token limits. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function isAvailable(c: Candidate, now: Date, promptTokens: number): boolean {
  if (c.cooldown_until && new Date(c.cooldown_until) > now) return false;
  if (c.requests_today >= Math.max(1, Math.floor(c.rpd * HEADROOM))) return false;
  if (c.requests_last_minute >= c.rpm) return false;
  if (c.tpm && c.tokens_last_minute + promptTokens + c.max_tokens > c.tpm) return false;
  if (c.tpd && c.tokens_today + promptTokens + c.max_tokens > Math.floor(c.tpd * HEADROOM)) return false;
  return true;
}

/** The next midnight in a timezone, as an absolute time. */
export function nextMidnight(tz: string, now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const h = get('hour') % 24;
  const secondsIntoDay = h * 3600 + get('minute') * 60 + get('second');
  return new Date(now.getTime() + (86_400 - secondsIntoDay) * 1000);
}

/** When this candidate could be tried again, if it is unavailable now. */
function availableAgainAt(c: Candidate, now: Date): Date {
  if (c.cooldown_until && new Date(c.cooldown_until) > now) return new Date(c.cooldown_until);
  if (c.requests_today >= Math.floor(c.rpd * HEADROOM)) return nextMidnight(c.reset_tz, now);
  return new Date(now.getTime() + SHORT_COOLDOWN_MS);
}

/** Pulls the first JSON object out of a model's reply (models sometimes wrap it in prose or ``` fences). */
export function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error('no_json_in_reply');
  }
}

function cooldownFor(status: number, body: string, headers: Headers, c: Candidate, now: Date): Date | null {
  if (status === 429) {
    const retry = Number(headers.get('retry-after'));
    if (retry > 0 && retry < 3600) return new Date(now.getTime() + retry * 1000);
    if (/per.?day|daily|quota|RESOURCE_EXHAUSTED|requests per day/i.test(body)) return nextMidnight(c.reset_tz, now);
    return new Date(now.getTime() + SHORT_COOLDOWN_MS);
  }
  if (status >= 500 || status === 0) return new Date(now.getTime() + SHORT_COOLDOWN_MS);
  if (status === 401 || status === 403) return new Date(now.getTime() + 60 * 60_000); // bad key: back off an hour
  return null; // 400s: our request was wrong for this model; just try the next one
}

export async function callAI<T>(req: AIRequest<T>, deps: RouterDeps): Promise<AIResult<T>> {
  const now = deps.now ?? (() => new Date());
  const timeoutMs = deps.timeoutMs ?? 25_000;
  const promptTokens = estimateTokens(req.system + req.user);
  const candidates = await deps.candidates(req.tier);
  let earliest: Date | null = null;

  for (const c of candidates) {
    const t = now();
    if (!isAvailable(c, t, promptTokens)) {
      const at = availableAgainAt(c, t);
      if (!earliest || at < earliest) earliest = at;
      continue;
    }
    const key = deps.apiKey(c.provider);
    if (!key) continue;

    const body: Record<string, unknown> = {
      model: c.model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
      max_tokens: c.max_tokens,
      temperature: req.temperature ?? 0.4,
      ...c.extra,
    };
    if (c.provider !== 'openrouter') body.response_format = { type: 'json_object' };

    const started = Date.now();
    let status = 0;
    let text = '';
    let headers = new Headers();
    let usage: { prompt_tokens?: number; completion_tokens?: number } = {};
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await deps.fetch(`${BASE_URLS[c.provider]}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      status = res.status;
      headers = res.headers;
      text = await res.text();
    } catch (e) {
      text = `network_error: ${(e as Error).message}`;
    }
    const latencyMs = Date.now() - started;

    if (status !== 200) {
      const cooldownUntil = cooldownFor(status, text, headers, c, now());
      await deps.record({
        modelId: c.id, task: req.task, ok: false, status: status || null, latencyMs,
        promptTokens: null, completionTokens: null, error: text.slice(0, 300), cooldownUntil,
      });
      continue;
    }

    try {
      const json = JSON.parse(text);
      usage = json.usage ?? {};
      const content: string = json.choices?.[0]?.message?.content ?? '';
      if (!content) throw new Error(`empty_reply (finish_reason=${json.choices?.[0]?.finish_reason})`);
      const data = req.parse(extractJson(content));
      await deps.record({
        modelId: c.id, task: req.task, ok: true, status, latencyMs,
        promptTokens: usage.prompt_tokens ?? null, completionTokens: usage.completion_tokens ?? null,
        error: null, cooldownUntil: null,
      });
      return { data, modelId: c.id };
    } catch (e) {
      await deps.record({
        modelId: c.id, task: req.task, ok: false, status, latencyMs,
        promptTokens: usage.prompt_tokens ?? null, completionTokens: usage.completion_tokens ?? null,
        error: `invalid_output: ${(e as Error).message}`.slice(0, 300), cooldownUntil: null,
      });
    }
  }
  throw new AIRestingError(earliest);
}
