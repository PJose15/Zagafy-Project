// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const endpoint = 'https://00000000000000000000000000000000.r2.cloudflarestorage.com';
const monitor = 'https://hc-ping.com/00000000-0000-0000-0000-000000000000';
const daily = monitor.slice(0, -1) + '1';
let dir: string;

function stub(name: string, body: string) {
  writeFileSync(join(dir, name), '#!/bin/bash\nset -eu\n' + body + '\n', { mode: 0o700 });
}

function run(script: string, scenario: string, args: string[] = [], extra = {}) {
  const result = spawnSync('bash', [script, ...args], {
    encoding: 'utf8', timeout: 10_000,
    env: {
      NODE_ENV: 'test', PATH: `${dir}:/usr/bin:/bin`, TMPDIR: dir, SCENARIO: scenario,
      PGHOST: 'ep-fixture.test.neon.tech', PGPASSWORD: 'reader-secret',
      R2_ENDPOINT: endpoint, R2_BUCKET: 'fixture', AWS_ACCESS_KEY_ID: 'fixture-key',
      AWS_SECRET_ACCESS_KEY: 'storage-secret', BACKUP_RECIPIENT: 'age1fixture',
      BACKUP_HEARTBEAT_URL: monitor, BACKUP_DAILY_HEARTBEAT_URL: daily,
      BACKUP_TIER: 'frequent', VERIFIED_TIER: 'frequent', GITHUB_OUTPUT: join(dir, 'outputs'), ...extra,
    },
  });
  expect(result.error).toBeUndefined();
  expect(result.stdout + result.stderr).not.toMatch(/reader-secret|storage-secret|hc-ping|private manuscript/);
  expect(readdirSync(dir).filter(f => f.startsWith('zagafy-'))).toEqual([]);
  return result;
}

describe.skipIf(process.platform === 'win32')('encrypted database backups', () => {
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'zagafy-drill-'));
    stub('psql', `
[[ "$PGUSER" == zagafy_backup && "$PGDATABASE" == zagafy_staging ]] || exit 1
[[ "$PGSSLMODE" == verify-full && "$PGCHANNELBINDING" == require ]] || exit 1
[[ -z "\${AWS_SECRET_ACCESS_KEY:-}" ]] || exit 1
cat >/dev/null
if [[ "$SCENARIO" != unsafe-role ]]; then echo 15; fi`);
    stub('pg_dump', `
[[ "$SCENARIO" != dump-error && "$*" != *reader-secret* ]] || exit 1
for arg in "$@"; do
  if [[ "$arg" == --file=* ]]; then echo "private manuscript" > "\${arg#--file=}"; fi
done`);
    stub('pg_restore', `
if [[ "$1" == --list ]]; then
  for t in users stories chapters chapter_versions story_snapshots story_collaborators sync_tombstones comments deleted_stories sessions chat_messages checkout_attempts stripe_events writer_insights; do
    echo "1; 0 5 TABLE DATA public $t owner"
  done
  if [[ "$SCENARIO" != partial ]]; then echo '1; 0 5 TABLE DATA drizzle __drizzle_migrations owner'; fi
else
  [[ "$SCENARIO" != unreadable ]] || exit 1
fi`);
    stub('age', `
[[ "$SCENARIO" != encryption-error && -z "\${PGPASSWORD:-}" && "$1" == -r && "$3" == -o ]] || exit 1
grep -q 'private manuscript' "$5"
echo encrypted > "$4"`);
    stub('aws', `
[[ -z "\${PGPASSWORD:-}" && "$1" == s3api && "$*" == *"--endpoint-url $R2_ENDPOINT"* ]] || exit 1
echo "$2" >> "$TMPDIR/operations"
case "$2" in
  list-objects-v2)
    if [[ "$SCENARIO" == full ]]; then echo 9000000000
    elif [[ "$SCENARIO" == near-full ]]; then echo 8000000000
    elif [[ "$SCENARIO" == unavailable ]]; then exit 1
    else echo 0; fi ;;
  put-object)
    [[ "$SCENARIO" != upload-error && "$7" == --if-none-match && "$8" == '*' ]] || exit 1
    [[ "$(cat "$6")" == encrypted ]] || exit 1
    cp "$6" "$TMPDIR/object"
    echo "$4" > "$TMPDIR/key" ;;
  get-object)
    [[ "$SCENARIO" != missing && "$4" == "$(cat "$TMPDIR/key")" ]] || exit 1
    if [[ "$SCENARIO" == mismatch ]]; then echo broken > "$5"; else cp "$TMPDIR/object" "$5"; fi ;;
  *) exit 2 ;;
esac`);
    stub('curl', `
[[ "$*" != *hc-ping* && "$1" == -q && "$2" == --config && "$3" == - ]] || exit 1
[[ -z "\${BACKUP_HEARTBEAT_URL:-}\${BACKUP_DAILY_HEARTBEAT_URL:-}" ]] || exit 1
cat >> "$TMPDIR/request"
case "$SCENARIO" in
  offline) exit 7 ;;
  redirect) printf 'OK\\n301' ;;
  ignored) printf 'OK (not found)\\n200' ;;
  limited) printf 'OK (rate limited)\\n200' ;;
  html) printf '<html></html>\\n200' ;;
  *) printf 'OK\\n200' ;;
esac`);
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it.each(['success', 'unsafe-role', 'partial', 'dump-error', 'unreadable', 'encryption-error',
    'full', 'unavailable', 'upload-error', 'missing', 'mismatch'])('checks the entire readback for %s', scenario => {
    const result = run('scripts/backup-db.sh', scenario);
    expect(result.status === 0, result.stderr).toBe(scenario === 'success');
    const files = readdirSync(dir);
    const operations = files.includes('operations') ? readFileSync(join(dir, 'operations'), 'utf8') : '';
    expect(operations).not.toMatch(/delete|remove|^rm/m);
    if (scenario === 'success') {
      expect(result.stdout).toMatch(/Verified staging\/v2\/(frequent)\/\d{8}T\d{6}Z-([a-f0-9]{64})\.dump\.age SHA-256 \2/);
      expect(readFileSync(join(dir, 'outputs'), 'utf8')).toBe('verified_tier=frequent\n');
      expect(operations).toBe('list-objects-v2\nput-object\nget-object\n');
    } else {
      expect(result.stdout).not.toContain('Verified');
      expect(files).not.toContain('outputs');
      if (!['missing', 'mismatch'].includes(scenario)) expect(files).not.toContain('object');
    }
  });

  it('warns before the hard cap without losing the current recovery point', () => {
    const result = run('scripts/backup-db.sh', 'near-full');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('::warning::Check R2 capacity');
    expect(result.stdout).toContain('Verified staging/v2/frequent/');
  });

  it('writes a daily archive even if the run was delayed', () => {
    const result = run('scripts/backup-db.sh', 'success', [], { BACKUP_TIER: 'daily' });
    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, 'key'), 'utf8')).toMatch(/^staging\/v2\/daily\//);
    expect(readFileSync(join(dir, 'outputs'), 'utf8')).toBe('verified_tier=daily\n');
  });

  it.each([{ BACKUP_TIER: '' }, { BACKUP_TIER: '../v1' }, { PGHOST: 'ep-demo-pooler.us.neon.tech' }, { PGHOST: 'localhost' },
    { BACKUP_RECIPIENT: '' }, { R2_ENDPOINT: endpoint + '.invalid' }, { AWS_SECRET_ACCESS_KEY: '' },
  ])('rejects missing configuration or unexpected endpoints', invalid => {
    expect(run('scripts/backup-db.sh', 'invalid', [], invalid).status).not.toBe(0);
    expect(readdirSync(dir)).not.toContain('operations');
  });

  it.each(['success', 'failure', 'cancelled', 'skipped'])('reports %s without transmitting logs', outcome => {
    expect(run('scripts/backup/heartbeat.sh', 'ok', [outcome]).status).toBe(0);
    expect(readFileSync(join(dir, 'request'), 'utf8').trim()).toBe(
      `url = "${monitor}${outcome === 'success' ? '' : '/fail'}"`);
  });

  it.each(['success', 'failure'])('reports daily %s to both monitors', outcome => {
    const result = run('scripts/backup/heartbeat.sh', 'ok', [outcome],
      { BACKUP_TIER: 'daily', VERIFIED_TIER: 'daily' });
    expect(result.status).toBe(0);
    const suffix = outcome === 'success' ? '' : '/fail';
    expect(readFileSync(join(dir, 'request'), 'utf8'))
      .toBe([monitor, daily].map(url => `url = "${url}${suffix}"\n`).join(''));
  });

  it.each([{ VERIFIED_TIER: '' }, { VERIFIED_TIER: 'daily' }, { BACKUP_TIER: 'bad' },
    { BACKUP_DAILY_HEARTBEAT_URL: monitor }, { BACKUP_DAILY_HEARTBEAT_URL: '' },
  ])('reports a failure when evidence or monitoring is incomplete', invalid => {
    expect(run('scripts/backup/heartbeat.sh', 'ok', ['success'], invalid).status).toBe(1);
    expect(readFileSync(join(dir, 'request'), 'utf8').trim()).toBe(`url = "${monitor}/fail"`);
  });

  it('attempts daily notification even when the primary monitor is unreachable', () => {
    const result = run('scripts/backup/heartbeat.sh', 'offline', ['failure'], { BACKUP_TIER: 'daily' });
    expect(result.status).toBe(1);
    expect(readFileSync(join(dir, 'request'), 'utf8')).toContain(daily + '/fail');
  });

  it.each(['offline', 'redirect', 'ignored', 'limited', 'html'])('fails a non-acknowledged heartbeat (%s)', reason => {
    expect(run('scripts/backup/heartbeat.sh', reason, ['success']).status).not.toBe(0);
  });

  it('rejects an absent or invalid alert destination', () => {
    for (const url of ['', 'https://unexpected.invalid', monitor + '\nlocation']) {
      expect(run('scripts/backup/heartbeat.sh', 'ok', ['success'], { BACKUP_HEARTBEAT_URL: url }).status).not.toBe(0);
      expect(readdirSync(dir)).not.toContain('request');
    }
  });
});
