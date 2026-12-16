// Live smoke test of the AI router against the real providers, without the database.
// Reads keys from .env.backend; prints only model ids and short results, never keys.
// Usage: npx tsx scripts/ai-live-check.mjs
import { readFileSync } from 'node:fs';
import { callAI } from '../supabase/functions/_shared/ai/router.ts';

const env = Object.fromEntries(
  readFileSync('.env.backend', 'utf8').replace(/\r/g, '').split('\n')
    .filter((l) => /^[A-Z_]+\s*=/.test(l))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"(.*)"$/, '$1')]; }),
);
const KEYS = { gemini: env.GEMINI_API_KEY, groq: env.GROQ_API_KEY, openrouter: env.OPENROUTER_API_KEY };

const base = { rpm: 99, rpd: 999, tpm: null, tpd: null, requests_today: 0, tokens_today: 0,
  requests_last_minute: 0, tokens_last_minute: 0, cooldown_until: null, reset_tz: 'UTC' };
const MODELS = [
  { id: 'gemini-flash', provider: 'gemini', model: 'gemini-flash-latest', max_tokens: 1500, extra: {} },
  { id: 'gemini-flash-lite', provider: 'gemini', model: 'gemini-flash-lite-latest', max_tokens: 1500, extra: {} },
  { id: 'groq-oss-120b', provider: 'groq', model: 'openai/gpt-oss-120b', max_tokens: 2500, extra: { reasoning_effort: 'low' } },
  { id: 'groq-oss-20b', provider: 'groq', model: 'openai/gpt-oss-20b', max_tokens: 2000, extra: { reasoning_effort: 'low' } },
  { id: 'openrouter-gemma', provider: 'openrouter', model: 'google/gemma-4-31b-it:free', max_tokens: 1500, extra: {} },
];

const req = {
  tier: 'quality', task: 'live_check',
  system: 'You write short email replies. Answer ONLY with JSON: {"subject": string, "body": string}.',
  user: 'Email from Karim: "Can you send the updated deck before Tuesday?" Write a two-sentence reply saying yes, by Monday.',
  parse: (v) => { if (typeof v?.body !== 'string' || v.body.length < 10) throw new Error('bad body'); return v; },
};

for (const m of MODELS) {
  const started = Date.now();
  try {
    const r = await callAI(req, {
      candidates: async () => [{ ...base, ...m }],
      record: async (rec) => { if (!rec.ok) console.log(`  ${m.id} failed: status=${rec.status} ${rec.error?.slice(0, 140)}`); },
      apiKey: (p) => KEYS[p],
      fetch,
    });
    console.log(`OK  ${m.id} (${Date.now() - started} ms): ${r.data.body.slice(0, 90).replace(/\n/g, ' ')}…`);
  } catch (e) {
    console.log(`ERR ${m.id}: ${e.message}`);
  }
}
