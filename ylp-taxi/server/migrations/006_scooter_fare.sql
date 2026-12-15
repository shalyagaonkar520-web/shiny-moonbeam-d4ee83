-- Scooter rides: ₹19 per km, no base fare, minimum ₹19, no waiting charge.
-- Only applied if the admin has not changed the original fare yet.
INSERT INTO fare_settings (base_fare, min_fare, per_km, waiting_per_min, free_wait_minutes, additional_charge, additional_label)
SELECT 0, 19, 19, 0, 3, 0, ''
WHERE (SELECT (base_fare, min_fare, per_km, waiting_per_min) = (30, 50, 12, 1) FROM fare_settings ORDER BY id DESC LIMIT 1);
