-- Dev database guard: refuse to drop the core tables, however the DROP is issued
-- (DROP TABLE, DROP SCHEMA ... CASCADE, TypeORM dropSchema, ...).
-- Install once per dev database, as a superuser:
--   docker exec -i misskey-db-1 psql -U example-misskey-user -d misskey < scripts/dev-db-guard.sql
-- The function lives in its own schema; in `public` it would be dropped together with the schema.
-- To deliberately wipe the database, run `ALTER EVENT TRIGGER misskey_dev_guard DISABLE;` first
-- and `ENABLE` it again afterwards.

CREATE SCHEMA IF NOT EXISTS misskey_guard;

CREATE OR REPLACE FUNCTION misskey_guard.refuse_core_drop() RETURNS event_trigger AS $$
DECLARE
	r record;
BEGIN
	FOR r IN SELECT object_name FROM pg_event_trigger_dropped_objects()
		WHERE object_type = 'table' AND schema_name = 'public' AND object_name IN ('user', 'meta', 'migrations')
	LOOP
		RAISE EXCEPTION 'dev database guard: refusing to drop table "%". Run ALTER EVENT TRIGGER misskey_dev_guard DISABLE; first if this is intentional.', r.object_name;
	END LOOP;
END;
$$ LANGUAGE plpgsql;

DROP EVENT TRIGGER IF EXISTS misskey_dev_guard;
CREATE EVENT TRIGGER misskey_dev_guard ON sql_drop EXECUTE FUNCTION misskey_guard.refuse_core_drop();
