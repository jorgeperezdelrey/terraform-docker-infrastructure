BEGIN;
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS category varchar(30) NOT NULL DEFAULT 'General',
    ADD COLUMN IF NOT EXISTS priority varchar(10) NOT NULL DEFAULT 'medium',
    ADD COLUMN IF NOT EXISTS request_id uuid UNIQUE;

-- A committed write and its cache generation change in the same transaction.
CREATE TABLE IF NOT EXISTS board_version (
    singleton boolean PRIMARY KEY CHECK (singleton),
    revision uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO board_version (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION bump_board_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE board_version SET revision = gen_random_uuid();
    RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER tasks_changed
    AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON tasks
    FOR EACH STATEMENT EXECUTE FUNCTION bump_board_version();
CREATE OR REPLACE TRIGGER users_changed
    AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON users
    FOR EACH STATEMENT EXECUTE FUNCTION bump_board_version();
COMMIT;
