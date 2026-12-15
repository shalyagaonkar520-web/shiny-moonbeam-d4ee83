-- Every named place OpenStreetMap has around Yellapur, kept locally so search is fast and complete.
CREATE TABLE places (
  id           BIGSERIAL PRIMARY KEY,
  osm_type     CHAR(1) NOT NULL,            -- n / w / r
  osm_id       BIGINT NOT NULL,
  name         TEXT NOT NULL,
  name_search  TEXT NOT NULL,               -- lower-case name + other names, for search
  kind         TEXT NOT NULL,
  address      TEXT NOT NULL DEFAULT '',
  lat          DOUBLE PRECISION NOT NULL,
  lng          DOUBLE PRECISION NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (osm_type, osm_id)
);
CREATE INDEX places_name_idx ON places (name_search text_pattern_ops);
CREATE INDEX places_geo_idx ON places (lat, lng);

CREATE TABLE place_syncs (
  id           SERIAL PRIMARY KEY,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ,
  ok           BOOLEAN NOT NULL DEFAULT false,
  radius_km    NUMERIC(7,1) NOT NULL,
  total        INTEGER,
  by_kind      JSONB,
  source       TEXT,
  error        TEXT
);

-- Distance actually driven, added up point by point while the ride is in progress.
ALTER TABLE bookings
  ADD COLUMN travelled_km NUMERIC(9,3) NOT NULL DEFAULT 0,
  ADD COLUMN track_lat    DOUBLE PRECISION,
  ADD COLUMN track_lng    DOUBLE PRECISION,
  ADD COLUMN track_at     TIMESTAMPTZ;
ALTER TABLE ride_locations
  ADD COLUMN accuracy_m REAL,
  ADD COLUMN counted    BOOLEAN NOT NULL DEFAULT false;
