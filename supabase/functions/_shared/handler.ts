import { corsHeaders, json } from './cors.ts';
import { HttpError } from './admin.ts';
import { TapLimitError } from './taps.ts';

/** Wraps a function body with CORS preflight + uniform JSON errors. */
export function handle(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
    // "?warm=1" only boots the function (no sign-in, no data) so the next real call skips the ~2 s cold start.
    if (new URL(req.url).searchParams.has('warm')) return json(req, { warm: true });
    try {
      return json(req, await fn(req));
    } catch (e) {
      // Every AI model is out of quota or cooling down: tell the app when to try again.
      if ((e as Error).message === 'ai_resting') {
        const until = (e as { until?: Date | null }).until;
        return json(req, { error: 'ai_resting', until: until ? until.toISOString() : null }, 503);
      }
      // A button's daily allowance, its short gap, or the AI reserve: a friendly message plus details for the app.
      if (e instanceof TapLimitError) return json(req, { error: e.message, tap: { feature: e.feature, ...e.info } }, 429);
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      return json(req, { error: (e as Error).message }, status);
    }
  };
}
