import type { ApiSuccess, ApiError, ApiErrorCode } from './api-response';

function makeTimestamp(): string {
  return new Date().toISOString();
}

/**
 * Map common HTTP statuses onto our stable error codes. Used by routes that
 * only know "the upstream returned 429" and want a uniform code on the wire.
 */
export function statusToCode(status: number): ApiErrorCode {
  if (status === 400) return 'validation_failed';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status === 504) return 'upstream_timeout';
  if (status === 502 || status === 503) return 'upstream_unavailable';
  return 'internal_error';
}

/**
 * Client-side: parse a fetch response into the envelope. Returns the
 * discriminated union so callers can `if (!result.ok) {...}` cleanly.
 */
export type ParsedResponse<T> = ApiSuccess<T> | ApiError;

export async function parseApiResponse<T>(res: Response): Promise<ParsedResponse<T>> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return {
      ok: false,
      code: 'parse_error',
      message: 'Response was not valid JSON',
      error: 'Response was not valid JSON',
      requestId: '',
      timestamp: makeTimestamp(),
    };
  }

  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    if (b.ok === true) {
      return {
        ok: true,
        data: (b.data as T) ?? (body as T),
        requestId: typeof b.requestId === 'string' ? b.requestId : '',
        timestamp: typeof b.timestamp === 'string' ? b.timestamp : makeTimestamp(),
      };
    }
    if (b.ok === false) {
      return {
        ok: false,
        code: (b.code as ApiErrorCode) ?? statusToCode(res.status),
        message: typeof b.message === 'string' ? b.message : String(b.error ?? 'Unknown error'),
        error: typeof b.error === 'string' ? b.error : String(b.message ?? 'Unknown error'),
        details: b.details as Record<string, unknown> | undefined,
        requestId: typeof b.requestId === 'string' ? b.requestId : '',
        timestamp: typeof b.timestamp === 'string' ? b.timestamp : makeTimestamp(),
      };
    }
    // Legacy shape with no envelope — infer from HTTP status.
    if (res.ok) {
      return {
        ok: true,
        data: body as T,
        requestId: '',
        timestamp: makeTimestamp(),
      };
    }
    const message = typeof b.error === 'string' ? b.error : `HTTP ${res.status}`;
    return {
      ok: false,
      code: statusToCode(res.status),
      message,
      error: message,
      requestId: '',
      timestamp: makeTimestamp(),
    };
  }

  return {
    ok: false,
    code: 'parse_error',
    message: 'Response body was not an object',
    error: 'Response body was not an object',
    requestId: '',
    timestamp: makeTimestamp(),
  };
}
