import { NextRequest, NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { isStripeTestKey } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Read-only, token-gated attestation for staging release tests.
 * Checks configuration, schema and Redis connectivity. Paid providers need separate tests. */
export async function GET(request: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const token = process.env.HEALTH_TOKEN?.trim();
  if (!token) return NextResponse.json({ ok: false, code: 'probe_disabled' }, { status: 503, headers });
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (!timingSafeEqual(digest(request.headers.get('x-health-token') ?? ''), digest(token))) {
    return NextResponse.json({ ok: false, code: 'forbidden' }, { status: 403, headers });
  }
  const missing: string[] = [];
  if (process.env.ZAGAFY_STAGING !== 'true' || process.env.VERCEL_ENV !== 'preview') missing.push('isolated_preview_attestation');
  if (process.env.NEXT_PUBLIC_DEPLOYMENT_MODE !== 'saas') missing.push('saas_mode');
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_') || !process.env.CLERK_SECRET_KEY?.startsWith('sk_test_')) missing.push('clerk_development_instance');
  for (const key of ['DATABASE_URL', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) {
    if (!process.env[key]?.trim()) missing.push(key);
  }
  // This project has a dedicated staging database. Never run acceptance
  // fixtures against the main database even if a preview was misconfigured.
  try {
    const url = new URL(process.env.DATABASE_URL ?? '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname !== '/zagafy_staging') missing.push('staging_database');
  } catch { missing.push('staging_database'); }
  if (!isStripeTestKey(process.env.STRIPE_SECRET_KEY)) missing.push('stripe_test_mode');
  for (const key of ['CLERK_WEBHOOK_SECRET', 'STRIPE_WEBHOOK_SECRET']) {
    if (!process.env[key]?.startsWith('whsec_')) missing.push(key);
  }
  for (const plan of ['WRITER', 'AUTHOR', 'STUDIO']) {
    for (const interval of ['MONTHLY', 'YEARLY']) {
      const key = `STRIPE_PRICE_${plan}_${interval}`;
      if (!process.env[key]?.startsWith('price_')) missing.push(key);
    }
  }
  for (const key of ['GEMINI_API_KEY', 'ANTHROPIC_API_KEY']) {
    if (!process.env[key]?.trim() || process.env[key]?.startsWith('MY_')) missing.push(key);
  }
  const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? '';
  if (!/^[a-f0-9]{40}$/.test(commit)) missing.push('deployed_commit');
  // Do not contact an unverified/production database just to attest a test environment.
  if (!missing.length) {
    try {
      const columns = await db().execute<{ table_name: string; column_name: string }>(sql`
        SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name IN
          ('users','stories','chapters','chat_messages','sessions','sync_tombstones','deleted_stories','stripe_events','checkout_attempts')`);
      const rows = Array.isArray(columns) ? columns : (columns as unknown as {rows: {table_name:string;column_name:string}[]}).rows;
      const present = new Set(rows.map(row => `${row.table_name}.${row.column_name}`));
      for (const column of ['users.id','stories.version','chapters.version','chat_messages.metadata','chat_messages.version',
        'chat_messages.synced_at','sessions.synced_at','sync_tombstones.deleted_at','deleted_stories.recipients','stripe_events.id','checkout_attempts.user_id']) {
        if (!present.has(column)) missing.push(`schema:${column}`);
      }
    } catch {
      missing.push('database_read'); // Never return connection strings or database error details.
    }
  }
  if (!missing.length) {
    try {
      const redis = Redis.fromEnv({ retry: false, signal: AbortSignal.timeout(3000) });
      if (await redis.ping() !== 'PONG') missing.push('redis_ping');
    } catch {
      missing.push('redis_ping'); // Never expose provider errors or connection details.
    }
  }
  const ready = missing.length === 0;
  return NextResponse.json({ ok: ready, data: { scope: 'release-configuration', ready, commit, missing } }, {
    status: ready ? 200 : 503, headers,
  });
}
