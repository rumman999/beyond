import { corsHeaders, json } from './cors.ts';
import { HttpError } from './admin.ts';

/** Wraps a function body with CORS preflight + uniform JSON errors. */
export function handle(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
    try {
      return json(req, await fn(req));
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      return json(req, { error: (e as Error).message }, status);
    }
  };
}
