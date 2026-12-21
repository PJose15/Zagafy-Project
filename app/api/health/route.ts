import { ok } from '@/lib/api-response';
import { getRateLimitMode, getRateLimitHealth } from '@/lib/rate-limit';

export function GET() {
  const mode = getRateLimitMode();
  const { checked, reachable } = getRateLimitHealth();
  // A passive observation from this worker. Detailed health is on
  // /api/health/rate-limit, gated by HEALTH_TOKEN.
  // `ai` reports only whether each provider key is PRESENT (never the value),
  // so config gaps (e.g. a missing/mis-scoped ANTHROPIC_API_KEY) are diagnosable
  // without attempting a full generation.
  return ok({
    status: 'ok',
    timestamp: Date.now(),
    rateLimit: {
      mode,
      checked,
      reachable,
    },
    ai: {
      gemini: !!process.env.GEMINI_API_KEY,
      anthropic: !!process.env.ANTHROPIC_API_KEY,
    },
  });
}
