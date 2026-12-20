// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { evalOrigin } from '../../eval/origin';

type Step = { uses?: string; run?: string; with?: Record<string, unknown>; env?: Record<string, string> };
type Permissions = Record<string, string>;
type Job = { steps: Step[]; permissions?: Permissions; if?: string; environment?: string; needs?: string };
type Workflow = { on: Record<string, unknown>; permissions?: Permissions; jobs: Record<string, Job> };

const dir = '.github/workflows';
const workflows: Record<string, Workflow> = Object.fromEntries(
  readdirSync(dir).filter(file => /\.ya?ml$/.test(file)).map(file =>
    [file, parse(readFileSync(`${dir}/${file}`, 'utf8'))]),
);

describe('Administrator boundaries in GitHub Actions', () => {
  it('pins all external actions, discards checkout credentials and limits token permissions', () => {
    for (const [file, workflow] of Object.entries(workflows)) {
      expect(workflow.on).not.toHaveProperty('pull_request_target');
      for (const [name, job] of Object.entries(workflow.jobs)) {
        const id = `${file}/${name}`;
        const allowed = id === 'visual-baselines.yml/publish' ? { contents: 'write' }
          : id === 'codeql.yml/analyze' ? { contents: 'read', actions: 'read', 'security-events': 'write' }
            : { contents: 'read' };
        expect(job.permissions ?? workflow.permissions, id).toEqual(allowed);
        for (const step of job.steps) {
          if (step.uses) expect(step.uses, id).toMatch(/@[a-f0-9]{40}$/);
          if (step.uses?.startsWith('actions/checkout@')) {
            expect(step.with?.['persist-credentials'], id).toBe(false);
          }
          expect(step.run ?? '', id).not.toContain('secrets.');
        }
      }
    }
  });

  it('keeps backup credentials, eval settings and test credentials in their own jobs', () => {
    const backup = workflows['backup.yml'].jobs.backup;
    expect(backup.environment).toBe('staging-backups');
    const guard = "github.ref == format('refs/heads/{0}', github.event.repository.default_branch)";
    expect(backup.if).toBe(guard);
    const nightly = workflows['eval.yml'].jobs.eval;
    expect(nightly.if).toBe(guard);
    expect(JSON.stringify(nightly).match(/secrets\.\w+/g)).toEqual(['secrets.STAGING_URL']);
    const e2e = workflows['ci.yml'].jobs.e2e;
    const credentials = Object.values(e2e.steps.find(s => s.run === 'npx playwright test')?.env ?? {})
      .filter(value => value.includes('secrets.'));
    expect(credentials).toHaveLength(4);
    for (const expression of credentials) {
      expect(expression).toContain('github.event.pull_request.head.repo.full_name == github.repository &&');
      expect(expression).toContain('github.event.pull_request.user.login == github.repository_owner &&');
      expect(expression).toContain('github.actor == github.repository_owner && secrets.E2E_CLERK_');
    }
    for (const [file, workflow] of Object.entries(workflows)) {
      if (file !== 'backup.yml') expect(JSON.stringify(workflow)).not.toMatch(/secrets\.(BACKUP_|R2_)/);
    }
  });

  it('isolates the manual image publisher from application code', () => {
    const workflow = workflows['visual-baselines.yml'];
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(workflow.jobs['update-baselines'].if).toBe("github.ref_type == 'branch'");
    const { needs, steps } = workflow.jobs.publish;
    expect(needs).toBe('update-baselines');
    const commands = steps.map(step => step.run).join('\n');
    expect(commands).not.toMatch(/\b(npm|npx|node|playwright)\b|--force/);
    expect(commands).toContain('git add -- "$dest/$image"');
    expect(commands).toContain('push origin "HEAD:$GITHUB_REF"');
  });
});

describe('Avoid credential disclosures during administration', () => {
  it.each(['https://example.test/path', 'http://example.test', 'https://user:private@example.test',
    'https://example.test/?secret=private', 'https://example.test/#private', 'private'])(
    'rejects unsafe eval origins before reporting or sending a request (%s)', value => {
      expect(() => evalOrigin(value)).toThrow(/^Expected an HTTPS origin or a local HTTP origin without credentials, path or query$/);
    });
  it('accepts a bare HTTPS origin or a local runner', () => {
    expect(evalOrigin('https://staging.example.test/')).toBe('https://staging.example.test');
    expect(evalOrigin('http://localhost:3000')).toBe('http://localhost:3000');
  });
  it('refuses CLI keys and invalid development credentials without printing input', () => {
    for (const args of [[], ['private-sentinel']]) {
      const result = spawnSync(process.execPath, ['scripts/setup-e2e-clerk.mjs', ...args], {
        encoding: 'utf8', env: { NODE_ENV: 'test', E2E_SETUP_PK: 'pk_test_dummy', E2E_SETUP_SK: 'private-sentinel' },
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('docs/E2E.md');
      expect(result.stderr + result.stdout).not.toContain('private-sentinel');
    }
  });
});
