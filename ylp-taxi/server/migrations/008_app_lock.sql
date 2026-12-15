-- Admin can lock the customer app ("Coming soon"). Only IDs/passwords the admin creates can still open it.
CREATE TABLE IF NOT EXISTS app_lock_settings (
  id          SERIAL PRIMARY KEY,
  locked      BOOLEAN NOT NULL,
  updated_by  INTEGER REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO app_lock_settings (locked) SELECT false WHERE NOT EXISTS (SELECT 1 FROM app_lock_settings);

CREATE TABLE IF NOT EXISTS access_users (
  id             SERIAL PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  label          TEXT NOT NULL DEFAULT '',
  active         BOOLEAN NOT NULL DEFAULT true,
  created_by     INTEGER REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at  TIMESTAMPTZ
);
