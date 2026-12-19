import { previewEnvironment } from './readiness-fixture';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
const ping = vi.hoisted(() => vi.fn());
vi.mock('@upstash/redis', () => ({ Redis: { fromEnv: () => ({ ping }) } }));
const database = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock('@/db/client', () => ({ db: () => database }));
import { GET } from '@/app/api/health/readiness/route';
const request = (token = 'probe') => new NextRequest('http://localhost/api/health/readiness', { headers: { 'x-health-token': token } });
const columns = ['users.id','stories.version','chapters.version','chat_messages.metadata','chat_messages.version','chat_messages.synced_at','sessions.synced_at','sync_tombstones.deleted_at','deleted_stories.recipients','stripe_events.id','checkout_attempts.user_id']
  .map(column => { const [table_name,column_name]=column.split('.');return {table_name,column_name}; });
beforeEach(() => {
  ping.mockReset().mockResolvedValue('PONG');
  database.execute.mockReset().mockResolvedValue(columns);
  for(const [key,value] of Object.entries(previewEnvironment)) vi.stubEnv(key,value);
});
afterEach(()=>vi.unstubAllEnvs());
it('refuses missing/incorrect probe authentication before touching the database',async()=>{
 vi.stubEnv('HEALTH_TOKEN','');expect((await GET(request())).status).toBe(503);vi.stubEnv('HEALTH_TOKEN','probe');expect((await GET(request('wrong'))).status).toBe(403);expect(database.execute).not.toHaveBeenCalled();expect(ping).not.toHaveBeenCalled();
});
it.each([{VERCEL_ENV:'production'},{ZAGAFY_STAGING:'false'},{CLERK_SECRET_KEY:'sk_live_a'},{NEXT_PUBLIC_DEPLOYMENT_MODE:'embed'},{DATABASE_URL:''},
 {DATABASE_URL:'postgresql://private-db-value/zagafy'},{STRIPE_SECRET_KEY:'sk_live_example'},{STRIPE_PRICE_AUTHOR_YEARLY:''},
 {CLERK_WEBHOOK_SECRET:''},{STRIPE_WEBHOOK_SECRET:''},{GEMINI_API_KEY:'MY_GEMINI_API_KEY'},{ANTHROPIC_API_KEY:''}])('fails closed before database access with unsafe configuration: %j',async patch=>{
 for(const [key,value] of Object.entries(patch))vi.stubEnv(key,value);expect((await GET(request())).status).toBe(503);expect(database.execute).not.toHaveBeenCalled();expect(ping).not.toHaveBeenCalled();
});
it.each(['rkcs_test_fixture', 'rk_test_fixture'])('recognizes a restricted sandbox credential (%s)', async key => {
  vi.stubEnv('STRIPE_SECRET_KEY', key);
  expect((await GET(request())).status).toBe(200);
});
it('fails closed without exposing Redis errors when a configured database is archived', async () => {
  ping.mockRejectedValueOnce(new Error('private-redis-value'));
  const response = await GET(request());
  expect(response.status).toBe(503);
  const body = await response.text();
  expect(JSON.parse(body).data.missing).toContain('redis_ping');
  expect(body).not.toContain('private-');
});

it('requires a PONG before approving the staging configuration', async () => {
  ping.mockResolvedValueOnce('unexpected');
  const response = await GET(request());
  expect(response.status).toBe(503);
  expect((await response.json()).data.missing).toContain('redis_ping');
});

it('reports the deployed commit and migrated schema without caching or credential values',async()=>{
 const response=await GET(request());expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('private, no-store');const body=await response.text();expect(JSON.parse(body).data).toMatchObject({ready:true,commit:'a'.repeat(40),missing:[]});expect(body).not.toContain('private-');
});
it('rejects an old schema missing chat metadata or deletion receipts',async()=>{
 database.execute.mockResolvedValue(columns.filter(row=>!['metadata','recipients'].includes(row.column_name)));const response=await GET(request());expect(response.status).toBe(503);expect((await response.json()).data.missing).toEqual(['schema:chat_messages.metadata','schema:deleted_stories.recipients']);
});
it('redacts database failure details',async()=>{
 database.execute.mockRejectedValue(new Error('private-db-value'));const response=await GET(request());expect(response.status).toBe(503);expect(await response.text()).not.toContain('private-db-value');
});
