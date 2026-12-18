import { NextResponse } from 'next/server';

/**
 * Phase 3.1 — standardized API response envelope.
 *
 * Every server route returns one of these two shapes:
 *
 *   { ok: true,  data: T,            requestId, timestamp, ...legacyFields }
 *   { ok: false, code, message,      requestId, timestamp, error }
 *
 * Legacy fields (the old top-level data and `error` keys) are preserved on
 * the response so older client code keeps working during the migration.
 * New client code should call `parseApiResponse<T>()` and switch on `ok`.
 */

export type ApiErrorCode =
  | 'rate_limited'
  | 'quota_exceeded'
  | 'validation_failed'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'user_not_found'
  | 'invite_failed'
  | 'upstream_unavailable'
  | 'upstream_timeout'
  | 'parse_error'
  | 'internal_error'
  | 'cors_denied';

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  requestId: string;
  timestamp: string;
}

export interface ApiError {
  ok: false;
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
  /** Legacy alias — older clients read `body.error`. */
  error: string;
  requestId: string;
  timestamp: string;
}

/** Generate a unique request ID (UUID v4) for API response envelopes. */
export function makeRequestId(): string {
  return crypto.randomUUID();
}

function makeTimestamp(): string {
  return new Date().toISOString();
}

/**
 * Success response. The payload is exposed twice:
 *   - flattened onto the top level for legacy callers (`body.someField`)
 *   - inside `data` for new callers using parseApiResponse<T>().
 *
 * The flatten step is skipped if T is not an object so primitives still
 * appear under `data`.
 */
export function ok<T>(data: T, init?: { status?: number; requestId?: string }): NextResponse {
  const envelope = {
    ok: true as const,
    data,
    requestId: init?.requestId ?? makeRequestId(),
    timestamp: makeTimestamp(),
  };
  const body =
    data && typeof data === 'object' && !Array.isArray(data)
      ? { ...(data as Record<string, unknown>), ...envelope }
      : envelope;
  return NextResponse.json(body, { status: init?.status ?? 200 });
}

/**
 * Error response. Sets the `error` legacy field to `message` so older test
 * assertions (`expect(body.error).toBe('Foo')`) keep passing.
 */
export function err(
  code: ApiErrorCode,
  message: string,
  status: number,
  details?: Record<string, unknown>,
  init?: { requestId?: string },
): NextResponse {
  const body: ApiError = {
    ok: false,
    code,
    message,
    error: message,
    ...(details !== undefined ? { details } : {}),
    requestId: init?.requestId ?? makeRequestId(),
    timestamp: makeTimestamp(),
  };
  return NextResponse.json(body, { status });
}

// Keep the browser parser free of Next.js server runtime imports.
export { parseApiResponse, statusToCode, type ParsedResponse } from './parse-api-response';
