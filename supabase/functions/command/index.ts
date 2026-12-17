// Calendar commands: "move Thursday's sync to 4pm", "lunch with Sami tomorrow at 1".
// Reads the next 3 weeks of events, asks the AI for a structured proposal, checks it strictly,
// and puts it on the approval queue. Nothing changes in the calendar until the user approves.
import { admin, HttpError, requireAllowedUser } from '../_shared/admin.ts';
import { ai } from '../_shared/ai/index.ts';
import { buildProposal, commandPrompt, type AIAnswer } from '../_shared/command.ts';
import { getAccessToken } from '../_shared/google/client.ts';
import { listUpcoming } from '../_shared/google/calendar.ts';
import { handle } from '../_shared/handler.ts';
import { withTap } from '../_shared/taps.ts';

Deno.serve(handle(async (req) => {
  // Step timings (ms) come back in the response so slow steps are easy to spot.
  const t0 = Date.now();
  const ms: Record<string, number> = {};
  let last = t0;
  const mark = (k: string) => { const n = Date.now(); ms[k] = n - last; last = n; };
  const user = await requireAllowedUser(req);
  mark('auth');
  const { text } = await req.json().catch(() => ({}));
  const command = typeof text === 'string' ? text.trim() : '';
  if (!command) throw new HttpError(400, 'Type or say a command first');
  if (command.length > 500) throw new HttpError(400, 'Please keep commands short (under 500 characters)');
  return await withTap(user.id, 'command', async () => {

    const { data: st } = await admin.from('settings').select('timezone').eq('user_id', user.id).maybeSingle();
    const tz = st?.timezone ?? 'Asia/Dhaka';
    mark('settings');
    const token = await getAccessToken(user.id);
    mark('google_token');
    const events = await listUpcoming(token);
    mark('calendar');

    const prompt = commandPrompt({ text: command, events, tz });
    const { data: answer, modelId } = await ai<AIAnswer>({
      tier: 'quality',
      task: 'command',
      system: prompt.system,
      user: prompt.user,
      parse: (v) => {
        if (!v || typeof v !== 'object') throw new Error('not an object');
        return v as AIAnswer;
      },
    });

    mark('ai');
    const proposal = buildProposal(answer, events, tz);
    if (proposal.kind === 'question') return { question: proposal.question, ms: { ...ms, total: Date.now() - t0 } };

    const { data: row, error } = await admin.from('actions').insert({
      user_id: user.id,
      type: proposal.kind === 'create' ? 'event_create' : 'event_move',
      status: 'pending',
      title: proposal.title,
      payload: { ...proposal.payload, command },
      model: modelId,
      origin: 'command',
    }).select('id').single();
    if (error) throw new HttpError(500, `Could not save the proposal: ${error.message}`);
    mark('save');
    return { actionId: row.id, kind: proposal.kind, title: proposal.title, payload: proposal.payload, ms: { ...ms, total: Date.now() - t0 } };
  });
}));
