// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { callAnthropicMessages, supportsSamplingParams } from '@/lib/ai/anthropic';

const call = () => callAnthropicMessages({
  apiKey: 'test', messages: [{ role: 'user', content: 'fiction' }], system: 'test',
  maxTokens: 12, deadlineMs: 1000, perAttemptMs: 50,
});

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each([
  [400, 'Your credit balance is too low', 'credit'],
  [400, 'workspace spend limit reached', 'credit'],
  [400, 'invalid content', 'request'],
  [401, 'invalid key', 'credential'],
  [402, 'payment required', 'credit'],
  [403, 'denied', 'permission'],
  [404, 'model not found', 'model'],
] as const)('sanitizes provider status %i (%s)', async (status, message, reason) => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ error: { message: message + ' private-sample' } }, { status }));
  vi.stubGlobal('fetch', fetcher);
  const result = await call();
  expect(result).toEqual({ ok: false, kind: 'upstream', status, reason });
  expect(JSON.stringify(result)).not.toContain('private-sample');
  expect(fetcher).toHaveBeenCalledOnce();
});

it('includes the response body in the timeout budget', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async (_url: string, options: RequestInit) => ({
    ok: true,
    json: () => new Promise((_, reject) => options.signal?.addEventListener('abort', () =>
      reject(new DOMException('aborted', 'AbortError')))),
  }));
  const response = call();
  await vi.advanceTimersByTimeAsync(80);
  expect(await response).toMatchObject({ ok: false, kind: 'timeout', status: 504 });
});

it('omits optional sampling parameters for unrecognized models', () => {
  expect(supportsSamplingParams('claude-sonnet-5-5')).toBe(false);
  expect(supportsSamplingParams('claude-opus-4-7')).toBe(false);
});
