// Live check of calendar-command parsing against the real AI models, with sample events.
// No database, no calendar: it only shows what card each command would become.
// Reads keys from .env.backend; never prints them. Usage: npx tsx scripts/command-live-check.mjs
import { readFileSync } from 'node:fs';
import { callAI } from '../supabase/functions/_shared/ai/router.ts';
import { buildProposal, commandPrompt } from '../supabase/functions/_shared/command.ts';

const env = Object.fromEntries(
  readFileSync('.env.backend', 'utf8').replace(/\r/g, '').split('\n')
    .filter((l) => /^[A-Z_]+\s*=/.test(l))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"(.*)"$/, '$1')]; }),
);
const KEYS = { gemini: env.GEMINI_API_KEY, groq: env.GROQ_API_KEY, openrouter: env.OPENROUTER_API_KEY };
const base = { rpm: 99, rpd: 999, tpm: null, tpd: null, requests_today: 0, tokens_today: 0,
  requests_last_minute: 0, tokens_last_minute: 0, cooldown_until: null, reset_tz: 'UTC' };
const MODEL = process.argv[2] === 'gemini'
  ? { id: 'gemini-flash', provider: 'gemini', model: 'gemini-flash-latest', max_tokens: 1500, extra: {} }
  : { id: 'groq-oss-120b', provider: 'groq', model: 'openai/gpt-oss-120b', max_tokens: 2500, extra: { reasoning_effort: 'low' } };

const TZ = 'Asia/Dhaka';
const NOW = new Date('2026-12-16T04:00:00Z'); // Wednesday 10:00 in Dhaka
const events = [
  { id: 'a', summary: 'Team sync', start: { dateTime: '2026-12-17T09:00:00Z' }, end: { dateTime: '2026-12-17T09:30:00Z' }, attendees: [{ email: 'me@x.com', self: true }, { email: 'k@x.com' }], organizer: { self: true } },
  { id: 'b', summary: 'Dentist', start: { dateTime: '2026-12-18T05:00:00Z' }, end: { dateTime: '2026-12-18T06:00:00Z' }, organizer: { self: true } },
  { id: 'c', summary: 'Sync with investors', start: { dateTime: '2026-12-22T08:00:00Z' }, end: { dateTime: '2026-12-22T09:00:00Z' }, organizer: { self: true } },
];
const COMMANDS = [
  "move Thursday's sync to 4pm",
  'lunch with Sami tomorrow at 1',
  'call with karim@example.com friday 11am for 30 min',
  'ডেন্টিস্ট শুক্রবার বিকেল ৫টায় সরাও',
  'আগামীকাল সকাল ১০টায় টিম মিটিং',
  'move the sync',
];

for (const text of COMMANDS) {
  const p = commandPrompt({ text, events, tz: TZ, now: NOW });
  try {
    const r = await callAI({ tier: 'quality', task: 'command_check', system: p.system, user: p.user, parse: (v) => v }, {
      candidates: async () => [{ ...base, ...MODEL }],
      record: async (rec) => { if (!rec.ok) console.log(`   (${MODEL.id} status=${rec.status} ${(rec.error ?? '').slice(0, 120)})`); },
      apiKey: (k) => KEYS[k],
      fetch,
    });
    const prop = buildProposal(r.data, events, TZ, NOW);
    const out = prop.kind === 'question' ? `ASK  ${prop.question}` : `${prop.title} | ${prop.payload.start} -> ${prop.payload.end}${prop.payload.attendees?.length ? ` | ${prop.payload.attendees}` : ''}`;
    console.log(`${text}\n   => ${out}`);
  } catch (e) {
    console.log(`${text}\n   => ERROR ${e.message}`);
  }
}
