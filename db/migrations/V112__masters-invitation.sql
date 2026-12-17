-- Players invited to the UK Malifaux Masters, by qualifying year (2026 =
-- invited on the back of 2026 results). Entered by hand in admin.

CREATE TABLE masters_invitation (
  year integer NOT NULL,
  player_id integer NOT NULL REFERENCES player(id) ON DELETE CASCADE,
  accepted boolean NOT NULL DEFAULT false,
  updated_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (year, player_id)
);

CREATE INDEX idx_masters_invitation_player ON masters_invitation (player_id);
