-- YLP TAXI schema. Run by `npm run migrate` (also runs on server start).

CREATE SEQUENCE booking_code_seq START 1001;

-- Staff logins (admins and drivers). Customers do not have passwords.
CREATE TABLE users (
  id                   SERIAL PRIMARY KEY,
  email                TEXT NOT NULL UNIQUE,
  password_hash        TEXT NOT NULL,
  role                 TEXT NOT NULL CHECK (role IN ('admin', 'driver')),
  name                 TEXT NOT NULL DEFAULT '',
  phone                TEXT NOT NULL DEFAULT '',
  active               BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  failed_logins        INTEGER NOT NULL DEFAULT 0,
  locked_until         TIMESTAMPTZ,
  last_login_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE admin_users (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE drivers (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  is_online    BOOLEAN NOT NULL DEFAULT FALSE,
  last_lat     DOUBLE PRECISION,
  last_lng     DOUBLE PRECISION,
  last_seen_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE vehicles (
  id         SERIAL PRIMARY KEY,
  driver_id  INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  type       TEXT NOT NULL DEFAULT 'Car',
  make_model TEXT NOT NULL DEFAULT '',
  plate      TEXT NOT NULL DEFAULT '',
  color      TEXT NOT NULL DEFAULT '',
  seats      INTEGER NOT NULL DEFAULT 4,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX vehicles_driver_idx ON vehicles(driver_id);

CREATE TABLE customers (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Admin-set pricing. Append-only: the newest row is the current price list.
CREATE TABLE fare_settings (
  id                  SERIAL PRIMARY KEY,
  base_fare           NUMERIC(10,2) NOT NULL CHECK (base_fare >= 0),
  min_fare            NUMERIC(10,2) NOT NULL CHECK (min_fare >= 0),
  per_km              NUMERIC(10,2) NOT NULL CHECK (per_km >= 0),
  waiting_per_min     NUMERIC(10,2) NOT NULL CHECK (waiting_per_min >= 0),
  free_wait_minutes   INTEGER NOT NULL DEFAULT 3 CHECK (free_wait_minutes >= 0),
  additional_charge   NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (additional_charge >= 0),
  additional_label    TEXT NOT NULL DEFAULT '',
  updated_by          INTEGER REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                TEXT NOT NULL UNIQUE,
  customer_id         INTEGER NOT NULL REFERENCES customers(id),
  driver_id           INTEGER REFERENCES drivers(id),
  vehicle_id          INTEGER REFERENCES vehicles(id),
  status              TEXT NOT NULL CHECK (status IN (
    'BOOKING_CREATED','DRIVER_SEARCHING','DRIVER_ACCEPTED','DRIVER_ARRIVING',
    'PICKUP_OTP_VERIFIED','RIDE_IN_PROGRESS','COMPLETED',
    'CANCELLED','EXPIRED','NO_DRIVER_AVAILABLE')),
  pickup_lat          DOUBLE PRECISION NOT NULL,
  pickup_lng          DOUBLE PRECISION NOT NULL,
  pickup_address      TEXT NOT NULL,
  drop_lat            DOUBLE PRECISION NOT NULL,
  drop_lng            DOUBLE PRECISION NOT NULL,
  drop_address        TEXT NOT NULL,
  distance_km         NUMERIC(8,2) NOT NULL,
  duration_min        NUMERIC(8,1) NOT NULL,
  route_source        TEXT NOT NULL DEFAULT 'osrm',
  fare                NUMERIC(10,2) NOT NULL,
  fare_breakdown      JSONB NOT NULL DEFAULT '{}'::jsonb,
  fare_settings_id    INTEGER REFERENCES fare_settings(id),
  waiting_charge      NUMERIC(10,2) NOT NULL DEFAULT 0,
  final_fare          NUMERIC(10,2),
  actual_distance_km  NUMERIC(8,2),
  expires_at          TIMESTAMPTZ,
  accepted_at         TIMESTAMPTZ,
  arriving_at         TIMESTAMPTZ,
  arrived_at          TIMESTAMPTZ,
  picked_up_at        TIMESTAMPTZ,
  completed_at        TIMESTAMPTZ,
  cancelled_at        TIMESTAMPTZ,
  cancelled_by        TEXT,
  cancel_reason       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX bookings_status_idx   ON bookings(status);
CREATE INDEX bookings_customer_idx ON bookings(customer_id, created_at DESC);
CREATE INDEX bookings_driver_idx   ON bookings(driver_id, created_at DESC);
CREATE INDEX bookings_created_idx  ON bookings(created_at DESC);
-- A customer or a driver can only be on one live ride at a time.
CREATE UNIQUE INDEX bookings_one_live_per_customer ON bookings(customer_id)
  WHERE status IN ('BOOKING_CREATED','DRIVER_SEARCHING','DRIVER_ACCEPTED','DRIVER_ARRIVING','PICKUP_OTP_VERIFIED','RIDE_IN_PROGRESS');
CREATE UNIQUE INDEX bookings_one_live_per_driver ON bookings(driver_id)
  WHERE driver_id IS NOT NULL AND status IN ('DRIVER_ACCEPTED','DRIVER_ARRIVING','PICKUP_OTP_VERIFIED','RIDE_IN_PROGRESS');

-- The pickup code. The customer reads it out, the driver types it in.
-- otp_hash is what is checked; otp_enc lets the customer's own screen show it.
CREATE TABLE ride_otp (
  booking_id         UUID PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  otp_hash           TEXT NOT NULL,
  otp_enc            TEXT NOT NULL,
  expires_at         TIMESTAMPTZ NOT NULL,
  attempts           INTEGER NOT NULL DEFAULT 0,
  regenerated_count  INTEGER NOT NULL DEFAULT 0,
  verified_at        TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ride_locations (
  id          BIGSERIAL PRIMARY KEY,
  booking_id  UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  driver_id   INTEGER NOT NULL REFERENCES drivers(id),
  lat         DOUBLE PRECISION NOT NULL,
  lng         DOUBLE PRECISION NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ride_locations_booking_idx ON ride_locations(booking_id, recorded_at);

CREATE TABLE ride_history (
  id          BIGSERIAL PRIMARY KEY,
  booking_id  UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  actor_type  TEXT NOT NULL,
  actor_id    INTEGER,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ride_history_booking_idx ON ride_history(booking_id, created_at);

-- A driver who declined a request no longer sees it.
CREATE TABLE ride_rejections (
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  driver_id  INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, driver_id)
);

CREATE TABLE notifications (
  id         BIGSERIAL PRIMARY KEY,
  channel    TEXT NOT NULL,
  audience   TEXT NOT NULL,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL,
  error      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  details     JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip          TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs(created_at DESC);

-- Cached OpenStreetMap lookups (Nominatim, Overpass, routes), so the public
-- services are asked as rarely as possible.
CREATE TABLE geo_cache (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

INSERT INTO fare_settings (base_fare, min_fare, per_km, waiting_per_min, free_wait_minutes, additional_charge, additional_label)
VALUES (30, 50, 12, 1, 3, 0, '');
