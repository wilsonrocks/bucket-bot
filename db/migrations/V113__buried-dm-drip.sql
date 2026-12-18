-- Buried DMs go out one at a time ("drip"), one every dm_interval_minutes,
-- 08:00–22:00 UK only, driven by a minute cron in the backend.
-- dm_interval_minutes null = no drip running.

ALTER TABLE buried_year
  ADD COLUMN dm_interval_minutes integer CHECK (dm_interval_minutes >= 1),
  ADD COLUMN dm_next_at timestamp without time zone;

-- Set when a DM couldn't be delivered (DMs closed, left the server), so the
-- drip moves on instead of retrying that player every tick.
ALTER TABLE buried_player ADD COLUMN dm_failed_at timestamp without time zone;
