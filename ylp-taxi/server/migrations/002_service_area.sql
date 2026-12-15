-- Where YLP TAXI takes bookings. Append-only like fare_settings: the newest row is in force.
-- mode 'india'  : anywhere in India (approximate box check)
-- mode 'radius' : within radius_km of the service centre (Yellapur)
CREATE TABLE service_area_settings (
  id          SERIAL PRIMARY KEY,
  mode        TEXT NOT NULL CHECK (mode IN ('india', 'radius')),
  radius_km   NUMERIC(7,1) NOT NULL CHECK (radius_km >= 1 AND radius_km <= 3500),
  max_trip_km NUMERIC(7,1) NOT NULL DEFAULT 40 CHECK (max_trip_km >= 1 AND max_trip_km <= 4000),
  updated_by  INTEGER REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO service_area_settings (mode, radius_km, max_trip_km) VALUES ('india', 12, 40);
