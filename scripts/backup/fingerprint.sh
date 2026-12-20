#!/usr/bin/env bash
# For a controlled drill only. Compare stable snapshots in private, without
# writing or printing any rows. Real traffic can change the source between reads.
set -euo pipefail
digest=$(psql -XqAtw -v ON_ERROR_STOP=1 <<'SQL' | shasum -a 256
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL timezone = 'UTC';
SELECT format('SELECT %L; SELECT to_jsonb(t)::text FROM %I.%I t ORDER BY to_jsonb(t)::text COLLATE "C"',
              schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname IN ('public','drizzle')
ORDER BY schemaname COLLATE "C", tablename COLLATE "C"
\gexec
COMMIT;
SQL
)
echo "${digest%% *}"
