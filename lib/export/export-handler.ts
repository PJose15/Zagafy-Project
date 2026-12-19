/**
 * MP-04 — shared request handling for the DOCX/PDF export routes.
 *
 * Parses + validates the manuscript payload, enforces the free-tier export
 * rate cap (paid tiers and self-hosted embed mode are unlimited), and exposes
 * helpers for the binary download response.
 */

import { isEdition } from './edition';
import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { requireUser, isAuthError } from '@/lib/auth';
import { err } from '@/lib/api-response';
import { planMeetsRequirement } from '@/lib/billing';
import { getUserPlan } from '@/lib/get-user-plan';
import {
  buildManuscriptModel,
  type ManuscriptModel,
  type RawChapter,
  type ManuscriptAuthor,
} from './manuscript-model';

// Free-tier cap: a handful of exports per hour. Paid tiers are unlimited.
const FREE_TIER_MAX = 5;
const FREE_TIER_WINDOW_MS = 60 * 60 * 1000;
const MAX_CHAPTERS = 500;
const MAX_TOTAL_CONTENT = 8_000_000; // ~8MB of chapter text, defensive

export type PrepareResult =
  | { ok: false; response: NextResponse }
  | { ok: true; model: ManuscriptModel; filenameBase: string };

function asAuthor(value: unknown): ManuscriptAuthor {
  const v = (value ?? {}) as Record<string, unknown>;
  return {
    name: typeof v.name === 'string' ? v.name.slice(0, 200) : '',
    email: typeof v.email === 'string' ? v.email.slice(0, 200) : undefined,
    address: typeof v.address === 'string' ? v.address.slice(0, 500) : undefined,
  };
}

/** Sanitize a manuscript title into a safe download filename stem. */
export function sanitizeFilename(title: string): string {
  const base = title
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '_')
    .slice(0, 80);
  return base || 'manuscript';
}

export async function prepareExport(req: NextRequest): Promise<PrepareResult> {
  // Auth first so we can read the caller's plan for tier-aware gating.
  const authResult = await requireUser();
  if (isAuthError(authResult)) return { ok: false, response: authResult };

  // Free tier (and unknown plans) are rate-capped; paid tiers and embed mode
  // (self-hosted, no billing) are unlimited.
  let unlimited = authResult.embedMode;
  if (!unlimited) {
    const plan = await getUserPlan(authResult.userId);
    unlimited = planMeetsRequirement(plan, 'writer');
  }
  if (!unlimited) {
    const limited = await rateLimit(req, {
      maxRequests: FREE_TIER_MAX,
      windowMs: FREE_TIER_WINDOW_MS,
      // Key by account, not IP — the free export cap follows the user across
      // networks and cannot be reset by rotating IPs.
      keyOverride: `user:${authResult.userId}:export`,
    });
    if (limited) return { ok: false, response: limited };
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, response: err('parse_error', 'Invalid JSON body', 400) };
  }

  const b = (body ?? {}) as Record<string, unknown>;
  const title = typeof b.title === 'string' ? b.title : '';
  const rawChapters = Array.isArray(b.chapters) ? b.chapters : null;

  if (!rawChapters || rawChapters.length === 0) {
    return { ok: false, response: err('validation_failed', 'No chapters to export', 400) };
  }
  if (rawChapters.length > MAX_CHAPTERS) {
    return { ok: false, response: err('validation_failed', `Too many chapters (max ${MAX_CHAPTERS})`, 400) };
  }

  let totalLen = 0;
  const chapters: RawChapter[] = [];
  for (const raw of rawChapters) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const content = typeof r.content === 'string' ? r.content : '';
    totalLen += content.length;
    if (totalLen > MAX_TOTAL_CONTENT) {
      return { ok: false, response: err('validation_failed', 'Manuscript too large to export', 413) };
    }
    chapters.push({ title: typeof r.title === 'string' ? r.title : '', content });
  }

  const options = (b.options ?? {}) as Record<string, unknown>;
  const edition = options.edition;
  if (edition !== undefined && (!isEdition(edition) || !title.trim() || title.length > 500 ||
      chapters.some(c => c.title.length > 10000))) {
    return { ok: false, response: err('validation_failed', 'Invalid book design', 400) };
  }
  let model: ManuscriptModel;
  try {
    model = buildManuscriptModel({
      title,
      author: asAuthor(b.author),
      chapters,
      options: { titlePage: options.titlePage !== false, edition },
    });
  } catch {
    return { ok: false, response: err('validation_failed', 'Unreadable manuscript data', 400) };
  }

  if (model.totalWordCount === 0) {
    return { ok: false, response: err('validation_failed', 'Nothing to export — all selected chapters are empty', 400) };
  }

  if (edition && model.chapters.some(ch => !ch.wordCount)) {
    return { ok: false, response: err('validation_failed', 'Empty chapter in edition', 400) };
  }
  return { ok: true, model, filenameBase: sanitizeFilename(edition?.filename.trim() || title || 'manuscript') };
}

/**
 * Build an RFC 6266 Content-Disposition value. `sanitizeFilename` keeps Unicode
 * letters, so the raw name can't go in the quoted `filename="..."` token without
 * browsers garbling it. We emit an ASCII-folded `filename` for legacy parsers
 * plus an RFC 5987 `filename*=UTF-8''<percent-encoded>` that modern browsers
 * prefer and decode correctly.
 */
export function contentDisposition(filename: string): string {
  const ascii = filename
    .replace(/[^\x20-\x7E]/g, '_') // non-ASCII → underscore
    .replace(/["\\]/g, '_')        // quote/backslash break the quoted-string
    || 'manuscript';
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Build a binary download response from a generated buffer. */
export function downloadResponse(buffer: Buffer, contentType: string, filename: string): NextResponse {
  // Convert to a fresh ArrayBuffer-backed Uint8Array for a clean BodyInit.
  const body = new Uint8Array(buffer);
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': contentDisposition(filename),
      'Content-Length': String(body.byteLength),
      'Cache-Control': 'no-store',
    },
  });
}
