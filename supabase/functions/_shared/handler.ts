import { corsHeaders, json } from './cors.ts';
import { HttpError } from './admin.ts';

/** Wraps a function body with CORS preflight + uniform JSON errors. */
export function handle(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
    try {
      return json(req, await fn(req));
    } catch (e) {
      // Every AI model is out of quota or cooling down: tell the app when to try again.
      if ((e as Error).message === 'ai_resting') {
        const until = (e as { until?: Date | null }).until;
        return json(req, { error: 'ai_resting', until: until ? until.toISOString() : null }, 503);
      }
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      return json(req, { error: (e as Error).message }, status);
    }
  };
}
