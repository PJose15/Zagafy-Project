// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it.skipIf(process.platform === 'win32').each(['success', 'mismatch', 'dump-error'])(
  'checks backup readback and retains older objects until verification (%s)', scenario => {
    const dir = mkdtempSync(join(tmpdir(), 'zagafy-drill-'));
    try {
      writeFileSync(join(dir, 'pg_dump'), '#!/bin/bash\n[[ $SCENARIO == dump-error ]] && exit 1\necho "SELECT 1;"\n', { mode: 0o700 });
      writeFileSync(join(dir, 'aws'), `#!/bin/bash
set -eu
case "$2" in
  cp)
    if [[ "$4" != "-" ]]; then
      cp "$3" "$TMPDIR/object"
    elif [[ "$SCENARIO" == mismatch ]]; then
      echo broken
    else
      cat "$TMPDIR/object"
    fi ;;
  ls)
    echo "2001-01-01 00:00:00 5 unrelated.sql.gz"
    echo "2001-01-01 00:00:00 5 zagafy-backup-2001-01-01T000000Z.sql.gz"
    echo "2099-01-01 00:00:00 5 zagafy-backup-2099-01-01T000000Z.sql.gz" ;;
  rm) echo "$3" >> "$TMPDIR/removed" ;;
  *) exit 2 ;;
esac
`, { mode: 0o700 });
      const result = spawnSync('bash', ['scripts/backup-db.sh'], {
        encoding: 'utf8',
        env: { NODE_ENV: 'test', PATH: `${dir}:/usr/bin:/bin`, TMPDIR: dir, SCENARIO: scenario,
          DATABASE_URL: 'postgres://local.fixture/empty', R2_BUCKET: 'fixture', R2_ENDPOINT: 'https://storage.invalid' },
      });
      expect(result.status === 0, result.stderr).toBe(scenario === 'success');
      const remaining = readdirSync(dir);
      expect(remaining.some(file => file.startsWith('zagafy-db.'))).toBe(false);
      if (scenario === 'success') {
        expect(result.stdout).toMatch(/Verified .* SHA-256 [0-9a-f]{64}/);
        expect(readFileSync(join(dir, 'removed'), 'utf8').trim()).toBe('s3://fixture/weekly/zagafy-backup-2001-01-01T000000Z.sql.gz');
      } else expect(remaining).not.toContain('removed');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
