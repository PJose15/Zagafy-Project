-- Run once as the staging database owner. Set the login password separately
-- with psql's \password zagafy_backup. Never use the Neon admin role for dumps.
DO $setup$
BEGIN
  IF current_database() <> 'zagafy_staging' OR current_user <> 'zagafy_staging_owner' THEN
    RAISE EXCEPTION 'This setup is only for the Zagafy staging database owner';
  END IF;
  CREATE ROLE zagafy_backup LOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT 2;
  ALTER ROLE zagafy_backup SET default_transaction_read_only = on;
  GRANT CONNECT ON DATABASE zagafy_staging TO zagafy_backup;
  GRANT USAGE ON SCHEMA public, drizzle TO zagafy_backup;
  GRANT SELECT ON ALL TABLES IN SCHEMA public, drizzle TO zagafy_backup;
  GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, drizzle TO zagafy_backup;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public, drizzle GRANT SELECT ON TABLES TO zagafy_backup;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public, drizzle GRANT SELECT ON SEQUENCES TO zagafy_backup;
END
$setup$;
