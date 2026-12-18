# Dependency Management

> Phase 6.4 (SG-08). Updated 2026-06-09.

## Pinning policy

- Pin new runtime dependencies to exact versions. Some existing packages use ranges. Review the lockfile for the resolved versions.
- **Development dependencies** (`devDependencies`): ranges allowed. These never
  ship to users and updating them is low-risk.

## Automated updates

Dependabot is configured in `.github/dependabot.yml`:

- **npm**: weekly on Mondays, grouped by update type.
  - **Patch updates** (runtime + dev): auto-grouped for fast review.
  - **Minor/major updates**: individual PRs, require manual review.
- **GitHub Actions**: weekly version bumps.

### Auto-merge rules

Patch-level updates for runtime dependencies can be auto-merged if:
1. CI passes (lint, type-check, unit tests, audit, build).
2. No security advisories flag the updated version.

Configure GitHub auto-merge via repository settings > Branch protection >
Require status checks.

## Adding a new dependency

1. **Justify it.** Could a 20-line utility replace the package?
2. `npm install <pkg>@<exact-version>` — always specify an exact version for
   runtime deps.
3. Run `npm audit` locally to verify no new advisories.
4. Update this doc if the package has special security or licensing concerns.

## Auditing

GitHub CI checks production dependencies at high severity. The release check runs `npm audit --include=dev --audit-level=moderate` against the lockfile, including tools used for builds and tests. Investigate findings before release.

### Known overrides

- The Sentry bundler dependency uses `glob@14.0.6`. See the [glob advisory](https://github.com/advisories/GHSA-qxr8-q827-836c) and [minimatch advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4). Keep this override scoped to the bundler. Verify the Sentry-enabled build when changing it. Remove it when the upstream package resolves a patched version on its own.
- The typography plugin pins an older selector parser. Its override selects [postcss-selector-parser 6.1.5](https://github.com/advisories/GHSA-rj75-hqrm-r3gf). Remove it once the plugin resolves a patched version directly. Review the CSS build and Linux screenshots when changing it.
- The Next.js PostCSS override and the esbuild override for the migration tooling constrain transitive dependencies. Review the React Hooks lint plugin pin together with the ESLint configuration.
