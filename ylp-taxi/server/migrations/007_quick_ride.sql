-- Quick ride: the customer only gives a pickup and tells the rider where to go; the meter sets the fare.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS quick BOOLEAN NOT NULL DEFAULT false;
