-- A rider may accept their next ride(s) while still on one, but only one ride can be under way at a time.
DROP INDEX IF EXISTS bookings_one_live_per_driver;
CREATE UNIQUE INDEX IF NOT EXISTS bookings_one_underway_per_driver ON bookings(driver_id)
  WHERE driver_id IS NOT NULL AND status IN ('DRIVER_ARRIVING','PICKUP_OTP_VERIFIED','RIDE_IN_PROGRESS');
