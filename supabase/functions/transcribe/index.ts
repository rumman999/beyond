// Voice → text with Groq Whisper (free tier: 20 requests/min, 2,000/day, 28,800 audio-seconds/day).
// The app sends the recorded clip (max ~60 s) as the raw request body. The text goes back to
// the app so the user can check it before running it as a command.
import { admin, HttpError, requireAllowedUser } from '../_shared/admin.ts';
import { handle } from '../_shared/handler.ts';
import { withTap } from '../_shared/taps.ts';

const MAX_BYTES = 8 * 1024 * 1024;
const MODEL = 'whisper-large-v3'; // better than -turbo for Bangla

Deno.serve(handle(async (req) => {
  const user = await requireAllowedUser(req);
  const type = (req.headers.get('content-type') ?? '').split(';')[0].trim();
  if (!type.startsWith('audio/') && !type.startsWith('video/')) throw new HttpError(400, 'Send an audio recording');
  const audio = await req.arrayBuffer();
  if (audio.byteLength < 1000) throw new HttpError(400, 'That recording was empty. Hold the mic and speak.');
  if (audio.byteLength > MAX_BYTES) throw new HttpError(400, 'That recording is too long. Keep it under a minute.');

  return await withTap(user.id, 'voice', async () => {
    const key = Deno.env.get('GROQ_API_KEY');
    if (!key) throw new HttpError(500, 'Voice is not set up (missing Groq key)');

    // Language hint from Settings; "both" lets Whisper detect it.
    const { data: st } = await admin.from('settings').select('language').eq('user_id', user.id).maybeSingle();
    const ext = type.includes('mp4') || type.includes('m4a') || type.includes('aac') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([audio], { type }), `command.${ext}`);
    form.append('model', MODEL);
    form.append('response_format', 'json');
    form.append('temperature', '0');
    if (st?.language === 'bn' || st?.language === 'en') form.append('language', st.language);

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
  });
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after') ?? '60');
    const err = new Error('ai_resting') as Error & { until: Date };
    err.until = new Date(Date.now() + (Number.isFinite(wait) ? wait : 60) * 1000);
    throw err;
  }
  if (!res.ok) throw new HttpError(502, `Voice service error ${res.status}`);
  const body = await res.json();
  const text = String(body.text ?? '').trim();
  if (!text) throw new HttpError(422, "Couldn't hear anything. Try again a bit closer to the mic.");
  return { text };
  });
}));
