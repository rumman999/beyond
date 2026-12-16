// Edge Function wiring for the router: candidates/usage from Postgres, keys from secrets.
import { admin } from '../admin.ts';
import { callAI, type AIRequest, type AIResult, type Candidate, type Provider, type Tier } from './router.ts';

export { AIRestingError } from './router.ts';

const KEY_ENV: Record<Provider, string> = {
  gemini: 'GEMINI_API_KEY',
  groq: 'GROQ_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
};

export function ai<T>(req: AIRequest<T>): Promise<AIResult<T>> {
  return callAI(req, {
    fetch,
    apiKey: (p) => Deno.env.get(KEY_ENV[p]),
    candidates: async (tier: Tier) => {
      const { data, error } = await admin.rpc('svc_ai_candidates', { p_tier: tier });
      if (error) throw new Error(`ai candidates: ${error.message}`);
      return (data ?? []) as Candidate[];
    },
    record: async (r) => {
      const { error } = await admin.rpc('svc_ai_record', {
        p_model: r.modelId,
        p_task: r.task,
        p_ok: r.ok,
        p_status: r.status,
        p_latency: r.latencyMs,
        p_prompt: r.promptTokens,
        p_completion: r.completionTokens,
        p_error: r.error,
        p_cooldown_until: r.cooldownUntil?.toISOString() ?? null,
      });
      if (error) console.error('ai record failed', error.message);
    },
  });
}
