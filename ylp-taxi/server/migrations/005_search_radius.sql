-- How far from the pickup place search looks (destination suggestions stay local, e.g. only Yellapur).
ALTER TABLE service_area_settings
  ADD COLUMN search_radius_km NUMERIC(7,1) NOT NULL DEFAULT 20 CHECK (search_radius_km >= 1 AND search_radius_km <= 3500);
